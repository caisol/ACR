// apps/web/src/lib/system/self-healing.ts
/**
 * Self-Healing + Self-Learning Engine
 * - Retry failed jobs
 * - Reassign stuck jobs
 * - Suppress broken sources
 * - Quarantine failing templates
 * - Reweight scoring models
 * - Recommend agent lifecycle changes
 *
 * HARD RULE: No adjustment may increase spend beyond limits.
 */

import { PrismaClient } from "@prisma/client";
import { retryFailedJobs, QUEUE_NAMES, getQueueStats } from "@asm/queue";

const prisma = new PrismaClient();

const SOURCE_FAILURE_THRESHOLD = 5;       // failures before suppression
const SOURCE_FAILURE_WINDOW_HOURS = 1;
const STUCK_JOB_THRESHOLD_MINUTES = 30;
const TEMPLATE_BAD_REPLY_RATE = 0.005;    // <0.5% reply = quarantine
const TEMPLATE_MIN_SENDS_FOR_EVAL = 50;
const AGENT_DISABLE_ROI_THRESHOLD = -0.5; // -50% ROI = recommend disable
const AGENT_UPGRADE_CONVERSION_THRESHOLD = 0.05; // 5% conversion = recommend upgrade

// ─── Main Health Check (run every 5 min via cron) ────────────────────────────

export async function runSelfHealingCycle(): Promise<{
  retriedJobs: number;
  suppressedSources: string[];
  quarantinedTemplates: string[];
  agentRecommendations: AgentRecommendation[];
}> {
  const [retriedJobs, suppressedSources, quarantinedTemplates, agentRecommendations] = await Promise.all([
    retryStuckJobs(),
    suppressFailingSources(),
    quarantineFailingTemplates(),
    evaluateAgentLifecycles(),
  ]);

  await prisma.agentActionLog.create({
    data: {
      action: "self_healing_cycle",
      status: "SUCCESS",
      output: {
        retriedJobs,
        suppressedSources,
        quarantinedTemplates: quarantinedTemplates.length,
        agentRecommendations: agentRecommendations.length,
      },
    },
  });

  return { retriedJobs, suppressedSources, quarantinedTemplates, agentRecommendations };
}

// ─── Retry Stuck Jobs ─────────────────────────────────────────────────────────

async function retryStuckJobs(): Promise<number> {
  const stuckCutoff = new Date(Date.now() - STUCK_JOB_THRESHOLD_MINUTES * 60 * 1000);

  const stuckJobs = await prisma.workerJob.findMany({
    where: {
      status: { in: ["RUNNING", "DISPATCHED"] },
      startedAt: { lt: stuckCutoff },
    },
    take: 50,
  });

  let retried = 0;
  for (const job of stuckJobs) {
    if (job.retryCount >= job.maxRetries) {
      await prisma.workerJob.update({
        where: { id: job.id },
        data: { status: "DEAD" },
      });
      await prisma.agentActionLog.create({
        data: {
          action: "job_marked_dead",
          status: "FAILURE",
          retryCount: job.retryCount,
          output: { jobId: job.id, reason: "max_retries_exceeded" },
        },
      });
      continue;
    }

    await prisma.workerJob.update({
      where: { id: job.id },
      data: { status: "RETRYING", retryCount: { increment: 1 } },
    });
    retried++;
  }

  // Also retry failed BullMQ jobs
  for (const queueName of Object.values(QUEUE_NAMES)) {
    try {
      await retryFailedJobs(queueName);
    } catch (_) {}
  }

  return retried;
}

// ─── Source Suppression ───────────────────────────────────────────────────────

async function suppressFailingSources(): Promise<string[]> {
  const windowStart = new Date(Date.now() - SOURCE_FAILURE_WINDOW_HOURS * 3600 * 1000);
  const suppressed: string[] = [];

  const sources = await prisma.sourceHealth.findMany({
    where: { isSuppressed: false },
  });

  for (const source of sources) {
    // Check recent failure rate
    const recentFailures = await prisma.agentActionLog.count({
      where: {
        action: "worker_scrape_result",
        status: "FAILURE",
        createdAt: { gte: windowStart },
        output: { path: ["source"], equals: source.source },
      },
    });

    if (recentFailures >= SOURCE_FAILURE_THRESHOLD) {
      await prisma.sourceHealth.update({
        where: { source: source.source },
        data: {
          isSuppressed: true,
          suppressedAt: new Date(),
          suppressReason: `${recentFailures} failures in ${SOURCE_FAILURE_WINDOW_HOURS}h`,
        },
      });

      await prisma.agentActionLog.create({
        data: {
          action: "source_suppressed",
          status: "SUCCESS",
          output: { source: source.source, failures: recentFailures },
        },
      });

      suppressed.push(source.source);
    }
  }

  return suppressed;
}

// ─── Template Quarantine ──────────────────────────────────────────────────────

async function quarantineFailingTemplates(): Promise<string[]> {
  const quarantined: string[] = [];

  const templates = await prisma.emailTemplate.findMany({
    where: {
      isActive: true,
      isQuarantine: false,
      sendCount: { gte: TEMPLATE_MIN_SENDS_FOR_EVAL },
    },
  });

  for (const template of templates) {
    const replyRate = Number(template.replyRate);
    const openRate = Number(template.openRate);

    // Quarantine if performance is extremely poor
    if (replyRate < TEMPLATE_BAD_REPLY_RATE && openRate < 0.01) {
      await prisma.emailTemplate.update({
        where: { id: template.id },
        data: { isQuarantine: true },
      });

      await prisma.agentActionLog.create({
        data: {
          action: "template_quarantined",
          status: "SUCCESS",
          output: {
            templateId: template.id,
            name: template.name,
            replyRate,
            openRate,
            sendCount: template.sendCount,
          },
        },
      });

      quarantined.push(template.name);
    }
  }

  return quarantined;
}

// ─── Agent Lifecycle Evaluation ───────────────────────────────────────────────

export interface AgentRecommendation {
  agentId: string;
  agentName: string;
  currentLifecycle: string;
  recommendation: "UPGRADE" | "DISABLE" | "NONE";
  reason: string;
  metrics: {
    roi: number;
    totalRevenue: number;
    totalCost: number;
    conversions: number;
  };
}

async function evaluateAgentLifecycles(): Promise<AgentRecommendation[]> {
  const recommendations: AgentRecommendation[] = [];

  const agents = await prisma.agentProfile.findMany({
    where: {
      isActive: true,
      lifecycle: { in: ["ACTIVE", "CANDIDATE"] },
    },
    include: {
      performanceLogs: {
        orderBy: { date: "desc" },
        take: 7, // last 7 days
      },
    },
  });

  for (const agent of agents) {
    const logs = agent.performanceLogs;
    if (logs.length < 3) continue; // Not enough data

    const totalRevenue = logs.reduce((s, l) => s + Number(l.revenue), 0);
    const totalCost = logs.reduce((s, l) => s + Number(l.cost), 0);
    const totalConversions = logs.reduce((s, l) => s + l.conversions, 0);
    const roi = totalCost > 0 ? (totalRevenue - totalCost) / totalCost : 0;

    const metrics = { roi, totalRevenue, totalCost, conversions: totalConversions };

    // DISABLE if ROI is deeply negative AND cost is non-trivial
    if (roi < AGENT_DISABLE_ROI_THRESHOLD && totalCost > 50) {
      // HARD RULE: don't delete, only recommend disable
      await prisma.agentProfile.update({
        where: { id: agent.id },
        data: {
          lifecycle: "DISABLE_RECOMMENDED",
          disableReason: `7-day ROI ${(roi * 100).toFixed(1)}% below threshold ${(AGENT_DISABLE_ROI_THRESHOLD * 100)}%`,
          lastRecommendAt: new Date(),
        },
      });

      recommendations.push({
        agentId: agent.id,
        agentName: agent.name,
        currentLifecycle: agent.lifecycle,
        recommendation: "DISABLE",
        reason: `7-day ROI is ${(roi * 100).toFixed(1)}% — sustained losses detected`,
        metrics,
      });
    }
    // UPGRADE if performing well
    else if (
      roi > 0.5 &&
      totalConversions > 2 &&
      agent.lifecycle === "ACTIVE"
    ) {
      await prisma.agentProfile.update({
        where: { id: agent.id },
        data: {
          lifecycle: "UPGRADE_RECOMMENDED",
          upgradeReason: `7-day ROI ${(roi * 100).toFixed(1)}% with ${totalConversions} conversions`,
          lastRecommendAt: new Date(),
        },
      });

      recommendations.push({
        agentId: agent.id,
        agentName: agent.name,
        currentLifecycle: agent.lifecycle,
        recommendation: "UPGRADE",
        reason: `Strong 7-day performance: ROI ${(roi * 100).toFixed(1)}%, ${totalConversions} conversions`,
        metrics,
      });
    }
  }

  return recommendations;
}

// ─── Spend Guard ──────────────────────────────────────────────────────────────

export async function checkAndTripSpendControls(): Promise<{ tripped: number }> {
  const controls = await prisma.spendControl.findMany({
    where: { isTripped: false },
  });

  let tripped = 0;

  for (const control of controls) {
    if (Number(control.spentAmount) >= Number(control.limitAmount)) {
      await prisma.spendControl.update({
        where: { id: control.id },
        data: { isTripped: true, trippedAt: new Date() },
      });

      await prisma.agentActionLog.create({
        data: {
          action: "spend_control_tripped",
          status: "SUCCESS",
          output: {
            controlId: control.id,
            type: control.type,
            limit: control.limitAmount,
            spent: control.spentAmount,
          },
        },
      });

      tripped++;
    }
  }

  return { tripped };
}

// ─── Self-Learning: Reweight Source Priority ─────────────────────────────────

export async function reweightSourcePriority(): Promise<void> {
  const sourceHealth = await prisma.sourceHealth.findMany({
    where: { isSuppressed: false },
  });

  for (const source of sourceHealth) {
    const revenuePerLead = Number(source.revenuePerLead);
    const costPerLead = Number(source.costPerLead);
    const successRate = source.successCount / Math.max(1, source.successCount + source.failureCount);

    // Priority = profitability signal × success rate (1–10 scale)
    const profitability = costPerLead > 0 ? (revenuePerLead - costPerLead) / costPerLead : 0;
    const newPriority = Math.min(10, Math.max(1, Math.round(5 + profitability * 3 + successRate * 2)));

    if (newPriority !== source.priority) {
      await prisma.sourceHealth.update({
        where: { source: source.source },
        data: { priority: newPriority },
      });
    }
  }
}
