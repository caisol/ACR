// apps/web/src/workers/processors.ts
/**
 * BullMQ Processor Workers (Node.js side)
 * These run server-side and handle:
 * - verification_jobs
 * - lead_scoring_jobs
 * - email_jobs
 * - task_routing_jobs
 * - report_jobs
 * - self_healing_jobs
 *
 * Python workers handle the scraping (worker_scrape_jobs).
 */

import { Worker, Job } from "bullmq";
import { PrismaClient } from "@prisma/client";
import {
  QUEUE_NAMES,
  createRedisConnection,
  VerificationJobPayload,
  LeadScoringJobPayload,
  EmailJobPayload,
  TaskRoutingJobPayload,
  ReportJobPayload,
  dispatchScoringJob,
  dispatchEmailJob,
  dispatchScrapeJob,
} from "@asm/queue";
import { scoreLead } from "@/lib/scoring/lead-scorer";
import { sendEmail, selectBestTemplate } from "@/lib/email/engine";
import { generateSameDayReport, generateCustomRangeReport } from "@/lib/reports/report-service";
import { runSelfHealingCycle, checkAndTripSpendControls } from "@/lib/system/self-healing";

const prisma = new PrismaClient();
const connection = createRedisConnection();

// ─── Verification Processor ───────────────────────────────────────────────────

export const verificationWorker = new Worker(
  QUEUE_NAMES.VERIFICATION_JOBS,
  async (job: Job<VerificationJobPayload>) => {
    const { leadId, runId, agentId, fields } = job.data;

    const lead = await prisma.lead.findUnique({ where: { id: leadId } });
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    const verified: Record<string, boolean> = {};

    for (const field of fields) {
      try {
        if (field === "email" && lead.email) {
          verified.email = await verifyEmail(lead.email);
        }
        if (field === "website" && lead.website) {
          verified.website = await verifyWebsite(lead.website);
        }
        if (field === "phone" && lead.phone) {
          verified.phone = isValidPhone(lead.phone);
        }
      } catch (err) {
        verified[field] = false;
      }
    }

    const allVerified = Object.values(verified).some(Boolean);

    await prisma.lead.update({
      where: { id: leadId },
      data: { status: allVerified ? "VERIFIED" : "CANDIDATE" },
    });

    await prisma.agentActionLog.create({
      data: {
        leadId,
        runId,
        agentId,
        action: "lead_verified",
        status: "SUCCESS",
        retryCount: job.attemptsMade,
        output: { verified, allVerified },
      },
    });

    if (runId) {
      await prisma.run.update({
        where: { id: runId },
        data: { leadsVerified: { increment: 1 } },
      });
    }

    // Always proceed to scoring
    await dispatchScoringJob({ leadId, runId, agentId });

    return { leadId, verified };
  },
  {
    connection,
    concurrency: 10,
    limiter: { max: 100, duration: 60000 }, // 100/min
  }
);

// ─── Lead Scoring Processor ───────────────────────────────────────────────────

export const scoringWorker = new Worker(
  QUEUE_NAMES.LEAD_SCORING_JOBS,
  async (job: Job<LeadScoringJobPayload>) => {
    const { leadId, runId, agentId } = job.data;

    const result = await scoreLead(leadId, agentId);

    await prisma.agentActionLog.create({
      data: {
        leadId,
        runId,
        agentId,
        action: "lead_scored",
        status: "SUCCESS",
        retryCount: job.attemptsMade,
        output: result,
      },
    });

    if (runId) {
      await prisma.run.update({
        where: { id: runId },
        data: { leadsScored: { increment: 1 } },
      });
    }

    // Auto-trigger outreach if score meets threshold
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: { policy: true },
    });

    const minScore = lead?.policy?.minScoreToEmail ?? 60;

    if (result.scoreTotal >= minScore && lead?.email) {
      await dispatchEmailJob({ leadId, runId, agentId });
    } else if (result.scoreTotal < minScore) {
      await prisma.agentActionLog.create({
        data: {
          leadId,
          runId,
          agentId,
          action: "email_skipped_low_score",
          status: "SKIPPED",
          output: { scoreTotal: result.scoreTotal, minScore },
        },
      });
    }

    return result;
  },
  { connection, concurrency: 20 }
);

// ─── Email Processor ──────────────────────────────────────────────────────────

export const emailWorker = new Worker(
  QUEUE_NAMES.EMAIL_JOBS,
  async (job: Job<EmailJobPayload>) => {
    const { leadId, runId, agentId, templateId } = job.data;

    const lead = await prisma.lead.findUnique({ where: { id: leadId } });
    if (!lead) throw new Error(`Lead ${leadId} not found`);
    if (!lead.email) {
      await prisma.agentActionLog.create({
        data: {
          leadId, runId, agentId,
          action: "email_skipped_no_email",
          status: "SKIPPED",
          output: { reason: "no_email_address" },
        },
      });
      return { skipped: true };
    }

    // Check if we already emailed this lead recently
    const recentEmail = await prisma.emailEvent.findFirst({
      where: {
        leadId,
        createdAt: { gte: new Date(Date.now() - 7 * 86400000) }, // 7 days
        status: { notIn: ["FAILED"] },
      },
    });

    if (recentEmail) {
      await prisma.agentActionLog.create({
        data: {
          leadId, runId, agentId,
          action: "email_skipped_recent",
          status: "SKIPPED",
          output: { recentEmailId: recentEmail.id, daysAgo: 7 },
        },
      });
      return { skipped: true, reason: "already_emailed" };
    }

    // Select best template
    const template = templateId
      ? await prisma.emailTemplate.findUnique({ where: { id: templateId } })
      : await selectBestTemplate(lead.vertical, lead.scoreTotal ?? 0);

    if (!template) {
      throw new Error(`No email template available for vertical=${lead.vertical}`);
    }

    // Render template
    const rendered = renderTemplate(template.bodyHtml, lead);
    const subject = renderTemplate(template.subject, lead);

    const result = await sendEmail({
      leadId,
      runId,
      agentId,
      toEmail: lead.email,
      subject,
      bodyHtml: rendered,
      bodyText: template.bodyText ? renderTemplate(template.bodyText, lead) : undefined,
      templateId: template.id,
    });

    if (!result.success) {
      throw new Error(result.error ?? "Email send failed");
    }

    return { success: true, messageId: result.messageId };
  },
  {
    connection,
    concurrency: 5,
    limiter: { max: 200, duration: 3600000 }, // 200/hr
  }
);

// ─── Task Routing Processor ───────────────────────────────────────────────────

export const taskRoutingWorker = new Worker(
  QUEUE_NAMES.TASK_ROUTING_JOBS,
  async (job: Job<TaskRoutingJobPayload>) => {
    const { leadId, runId, taskType, priority, assignToUserId } = job.data;

    // Auto-assign: find least-loaded operator
    let assignedToId = assignToUserId;
    if (!assignedToId) {
      const operator = await prisma.user.findFirst({
        where: { role: { in: ["ADMIN", "OPERATOR"] }, isActive: true },
        orderBy: { tasks: { _count: "asc" } },
      });
      assignedToId = operator?.id;
    }

    const task = await prisma.task.create({
      data: {
        leadId,
        runId,
        assignedToId,
        type: taskType as never,
        status: "OPEN",
        priority,
      },
    });

    await prisma.agentActionLog.create({
      data: {
        leadId,
        runId,
        action: "task_created",
        status: "SUCCESS",
        output: { taskId: task.id, assignedToId, taskType },
      },
    });

    return { taskId: task.id };
  },
  { connection, concurrency: 10 }
);

// ─── Report Processor ─────────────────────────────────────────────────────────

export const reportWorker = new Worker(
  QUEUE_NAMES.REPORT_JOBS,
  async (job: Job<ReportJobPayload>) => {
    const { reportJobId, type, startDate, endDate, timezone } = job.data;

    await prisma.reportJob.update({
      where: { id: reportJobId },
      data: { status: "RUNNING" },
    });

    let result;
    if (type === "same_day") {
      result = await generateSameDayReport(timezone);
    } else {
      result = await generateCustomRangeReport({
        startDate,
        endDate,
        timezone,
        agentId: job.data.agentId,
        verticals: job.data.verticals,
        sources: job.data.sources,
      });
    }

    await prisma.reportJob.update({
      where: { id: reportJobId },
      data: {
        status: "COMPLETED",
        result: result as Record<string, unknown>,
        generatedAt: new Date(),
      },
    });

    return { reportJobId, type };
  },
  { connection, concurrency: 3 }
);

// ─── Self-Healing Processor ───────────────────────────────────────────────────

export const selfHealingWorker = new Worker(
  QUEUE_NAMES.SELF_HEALING,
  async (job: Job) => {
    const action = job.data.action ?? "full_cycle";

    if (action === "full_cycle") {
      const result = await runSelfHealingCycle();
      await checkAndTripSpendControls();
      return result;
    }

    if (action === "check_spend") {
      return checkAndTripSpendControls();
    }
  },
  { connection, concurrency: 1 }
);

// ─── Discovery Processor ──────────────────────────────────────────────────────

export const discoveryWorker = new Worker(
  QUEUE_NAMES.DISCOVERY_JOBS,
  async (job: Job) => {
    const { policyId, runId, agentId, source, vertical, dorkTemplate, maxLeads } = job.data;

    // Check source is not suppressed
    const sourceHealth = await prisma.sourceHealth.findUnique({ where: { source } });
    if (sourceHealth?.isSuppressed) {
      await prisma.agentActionLog.create({
        data: {
          runId, agentId,
          action: "discovery_skipped_suppressed_source",
          status: "SKIPPED",
          output: { source, suppressReason: sourceHealth.suppressReason },
        },
      });
      return { skipped: true, reason: "source_suppressed" };
    }

    // Check spend controls
    const trippedControl = await prisma.spendControl.findFirst({
      where: { policyId, isTripped: true },
    });
    if (trippedControl) {
      await prisma.agentActionLog.create({
        data: {
          runId, agentId,
          action: "discovery_blocked_spend_control",
          status: "SKIPPED",
          output: { controlId: trippedControl.id, type: trippedControl.type },
        },
      });
      return { skipped: true, reason: "spend_control_tripped" };
    }

    // Generate search queries from dork template
    const queries = expandDorkTemplate(dorkTemplate, vertical);

    let dispatched = 0;
    for (const query of queries.slice(0, maxLeads)) {
      await dispatchScrapeJob({
        policyId,
        runId,
        agentId,
        workerId: "vps-worker-01",
        source,
        targetUrl: sourceToUrl(source, query),
        searchQuery: query,
      });
      dispatched++;
    }

    await prisma.agentActionLog.create({
      data: {
        runId, agentId,
        action: "discovery_dispatched",
        status: "SUCCESS",
        output: { source, dispatched, queries: queries.length },
      },
    });

    return { dispatched };
  },
  { connection, concurrency: 5 }
);

// ─── Error Handlers ───────────────────────────────────────────────────────────

const workers = [
  verificationWorker, scoringWorker, emailWorker,
  taskRoutingWorker, reportWorker, selfHealingWorker, discoveryWorker,
];

workers.forEach((worker) => {
  worker.on("failed", async (job, err) => {
    if (!job) return;
    console.error(`[Worker:${worker.name}] Job ${job.id} failed:`, err.message);

    await prisma.agentActionLog.create({
      data: {
        action: `${worker.name}_job_failed`,
        status: "FAILURE",
        retryCount: job.attemptsMade,
        errorMsg: err.message,
        output: { jobId: job.id, queue: worker.name },
      },
    }).catch(() => {});
  });

  worker.on("error", (err) => {
    console.error(`[Worker:${worker.name}] Worker error:`, err);
  });
});

// ─── Template Renderer ────────────────────────────────────────────────────────

function renderTemplate(template: string, lead: Record<string, unknown>): string {
  return template
    .replace(/{{company}}/gi, String(lead.companyName ?? ""))
    .replace(/{{contact}}/gi, String(lead.contactName ?? "there"))
    .replace(/{{city}}/gi, String(lead.city ?? ""))
    .replace(/{{vertical}}/gi, String(lead.vertical ?? ""))
    .replace(/{{website}}/gi, String(lead.website ?? ""))
    .replace(/{{score}}/gi, String(lead.scoreTotal ?? ""));
}

// ─── Dork Expander ────────────────────────────────────────────────────────────

function expandDorkTemplate(template: string, vertical: string): string[] {
  // Template: "restaurants near {city} Texas"
  // Expands into multiple city variants
  const cities = [
    "Dallas", "Houston", "Austin", "San Antonio", "Fort Worth",
    "El Paso", "Arlington", "Corpus Christi", "Plano", "Laredo",
  ];
  return cities.map((city) =>
    template.replace(/{city}/gi, city).replace(/{vertical}/gi, vertical)
  );
}

function sourceToUrl(source: string, query: string): string {
  const encoded = encodeURIComponent(query);
  const map: Record<string, string> = {
    google_maps: `https://www.google.com/maps/search/${encoded}/`,
    linkedin: `https://www.linkedin.com/search/results/companies/?keywords=${encoded}`,
    facebook: `https://www.facebook.com/search/pages/?q=${encoded}`,
    tdlr: `https://www.tdlr.texas.gov/LicenseSearch/licfile.asp?searchstring=${encoded}`,
  };
  return map[source] ?? `https://www.google.com/search?q=${encoded}`;
}

// ─── Verification Helpers ─────────────────────────────────────────────────────

async function verifyEmail(email: string): Promise<boolean> {
  // Basic syntax + MX check via external API (e.g., Hunter.io or internal)
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) return false;

  try {
    const domain = email.split("@")[1];
    const res = await fetch(`https://dns.google/resolve?name=${domain}&type=MX`);
    const data = await res.json() as { Answer?: unknown[] };
    return Array.isArray(data.Answer) && data.Answer.length > 0;
  } catch {
    return true; // Assume valid if we can't check
  }
}

async function verifyWebsite(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}

function isValidPhone(phone: string): boolean {
  return /^\+?[\d\s\-().]{7,15}$/.test(phone);
}

export default workers;
