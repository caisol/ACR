// apps/web/src/lib/scheduler/cron.ts
/**
 * Cron Scheduler — runs inside Next.js app on startup
 * or via a dedicated process in production.
 *
 * Schedules:
 * - Policy runs (from AdminPolicy.cronSchedule)
 * - Same-day report at 8am
 * - Hourly reports
 * - Self-healing cycle every 5 min
 * - Spend control check every 2 min
 */

import cron from "node-cron";
import { PrismaClient } from "@prisma/client";
import { toZonedTime, fromZonedTime } from "date-fns-tz";
import {
  dispatchDiscoveryJob,
  dispatchReportJob,
  selfHealingQueue,
  QUEUE_NAMES,
} from "@asm/queue";

const prisma = new PrismaClient();

export async function startScheduler() {
  console.log("[Scheduler] Starting...");

  // ── Self-healing every 5 min ──────────────────────────────────────────────
  cron.schedule("*/5 * * * *", async () => {
    await selfHealingQueue.add("self_heal", { action: "full_cycle" }, {
      jobId: `heal:${Date.now()}`,
    });
  });

  // ── Spend control check every 2 min ──────────────────────────────────────
  cron.schedule("*/2 * * * *", async () => {
    await selfHealingQueue.add("check_spend", { action: "check_spend" }, {
      jobId: `spend:${Date.now()}`,
    });
  });

  // ── Same-day report at 8:00 AM CDT ────────────────────────────────────────
  cron.schedule("0 8 * * *", async () => {
    const job = await prisma.reportJob.create({
      data: {
        type: "SAME_DAY",
        status: "PENDING",
        startDate: getStartOfDay("America/Chicago"),
        endDate: new Date(),
        timezone: "America/Chicago",
      },
    });

    await dispatchReportJob({
      reportJobId: job.id,
      type: "same_day",
      startDate: job.startDate.toISOString(),
      endDate: job.endDate.toISOString(),
      timezone: "America/Chicago",
    });
    console.log("[Scheduler] Same-day report queued:", job.id);
  }, { timezone: "America/Chicago" });

  // ── Hourly report ─────────────────────────────────────────────────────────
  cron.schedule("0 * * * *", async () => {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 3600000);

    const job = await prisma.reportJob.create({
      data: {
        type: "HOURLY",
        status: "PENDING",
        startDate: oneHourAgo,
        endDate: now,
        timezone: "America/Chicago",
      },
    });

    await dispatchReportJob({
      reportJobId: job.id,
      type: "hourly",
      startDate: oneHourAgo.toISOString(),
      endDate: now.toISOString(),
      timezone: "America/Chicago",
    });
  });

  // ── Policy-based discovery runs ──────────────────────────────────────────
  // Load active policies and register each as its own cron job
  // Re-check every 10 minutes for new/changed policies
  await registerPolicyCrons();
  cron.schedule("*/10 * * * *", async () => {
    await registerPolicyCrons();
  });

  console.log("[Scheduler] All crons registered.");
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getStartOfDay(timezone: string): Date {
  const now = new Date();
  const zonedNow = toZonedTime(now, timezone);
  const startOfDay = new Date(zonedNow);
  startOfDay.setHours(0, 0, 0, 0);
  return fromZonedTime(startOfDay, timezone);
}

// Track registered policy cron tasks so we can clean up stale ones
const registeredPolicyCrons = new Map<string, cron.ScheduledTask>();

async function registerPolicyCrons() {
  const policies = await prisma.adminPolicy.findMany({
    where: { status: "ACTIVE", cronSchedule: { not: null } },
  });

  const activePolicyIds = new Set(policies.map(p => p.id));

  // Remove crons for policies that are no longer active
  for (const [policyId, task] of registeredPolicyCrons) {
    if (!activePolicyIds.has(policyId)) {
      task.stop();
      registeredPolicyCrons.delete(policyId);
    }
  }

  for (const policy of policies) {
    if (!policy.cronSchedule || !cron.validate(policy.cronSchedule)) continue;
    if (registeredPolicyCrons.has(policy.id)) continue; // already registered

    const task = cron.schedule(policy.cronSchedule, async () => {
      try {
        // Check if a run is already active for this policy
        const activeRun = await prisma.run.findFirst({
          where: { policyId: policy.id, status: { in: ["PENDING", "RUNNING"] } },
        });
        if (activeRun) return;

        // Check spend controls
        const tripped = await prisma.spendControl.findFirst({
          where: { policyId: policy.id, isTripped: true },
        });
        if (tripped) {
          console.warn(`[Scheduler] Policy ${policy.id} spend control tripped, skipping`);
          return;
        }

        const run = await prisma.run.create({
          data: {
            policyId: policy.id,
            status: "PENDING",
            triggeredBy: "cron",
          },
        });

        await dispatchDiscoveryJob({
          policyId: policy.id,
          runId: run.id,
          agentId: "default",
          source: policy.source,
          vertical: policy.vertical,
          dorkTemplate: policy.dorkTemplate,
          maxLeads: policy.maxLeadsPerRun,
        });

        await prisma.run.update({ where: { id: run.id }, data: { status: "RUNNING", startedAt: new Date() } });
        console.log(`[Scheduler] Triggered run ${run.id} for policy ${policy.name}`);
      } catch (err) {
        console.error(`[Scheduler] Error triggering policy ${policy.id}:`, err);
      }
    });

    registeredPolicyCrons.set(policy.id, task);
  }
}
