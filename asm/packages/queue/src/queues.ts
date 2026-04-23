// packages/queue/src/queues.ts
import { Queue, Worker, QueueEvents, Job } from "bullmq";
import IORedis from "ioredis";

export const QUEUE_NAMES = {
  DISCOVERY_JOBS: "discovery_jobs",
  WORKER_SCRAPE_JOBS: "worker_scrape_jobs",
  VERIFICATION_JOBS: "verification_jobs",
  LEAD_SCORING_JOBS: "lead_scoring_jobs",
  EMAIL_JOBS: "email_jobs",
  TASK_ROUTING_JOBS: "task_routing_jobs",
  REPORT_JOBS: "report_jobs",
  SELF_HEALING: "self_healing_jobs",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

// ─── Redis Connection ───────────────────────────────────────────────────────

export function createRedisConnection() {
  return new IORedis({
    host: process.env.REDIS_HOST || "localhost",
    port: parseInt(process.env.REDIS_PORT || "6379"),
    password: process.env.REDIS_PASSWORD,
    maxRetriesPerRequest: null, // required for BullMQ
    enableReadyCheck: false,
  });
}

// ─── Queue Factory ──────────────────────────────────────────────────────────

export function createQueue(name: QueueName) {
  return new Queue(name, {
    connection: createRedisConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 2000, // 2s, 4s, 8s
      },
      removeOnComplete: { count: 500, age: 86400 }, // keep 24h
      removeOnFail: { count: 200, age: 604800 },    // keep 7d
    },
  });
}

// ─── All Queues ─────────────────────────────────────────────────────────────

export const discoveryQueue       = createQueue(QUEUE_NAMES.DISCOVERY_JOBS);
export const scrapeQueue          = createQueue(QUEUE_NAMES.WORKER_SCRAPE_JOBS);
export const verificationQueue    = createQueue(QUEUE_NAMES.VERIFICATION_JOBS);
export const leadScoringQueue     = createQueue(QUEUE_NAMES.LEAD_SCORING_JOBS);
export const emailQueue           = createQueue(QUEUE_NAMES.EMAIL_JOBS);
export const taskRoutingQueue     = createQueue(QUEUE_NAMES.TASK_ROUTING_JOBS);
export const reportQueue          = createQueue(QUEUE_NAMES.REPORT_JOBS);
export const selfHealingQueue     = createQueue(QUEUE_NAMES.SELF_HEALING);

// ─── Job Payload Types ──────────────────────────────────────────────────────

export interface DiscoveryJobPayload {
  policyId: string;
  runId: string;
  agentId: string;
  source: string;
  vertical: string;
  dorkTemplate: string;
  maxLeads: number;
}

export interface ScrapeJobPayload {
  policyId: string;
  runId: string;
  agentId: string;
  workerId: string;
  source: string;
  targetUrl: string;
  searchQuery: string;
  metadata?: Record<string, unknown>;
}

export interface VerificationJobPayload {
  leadId: string;
  runId: string;
  agentId: string;
  fields: ("email" | "phone" | "website" | "linkedin")[];
}

export interface LeadScoringJobPayload {
  leadId: string;
  runId: string;
  agentId: string;
  forceRescore?: boolean;
}

export interface EmailJobPayload {
  leadId: string;
  runId: string;
  agentId: string;
  templateId?: string;
  scheduledFor?: string; // ISO datetime
}

export interface TaskRoutingJobPayload {
  leadId: string;
  runId: string;
  taskType: string;
  priority: number;
  assignToUserId?: string;
}

export interface ReportJobPayload {
  reportJobId: string;
  type: "same_day" | "hourly" | "custom_range" | "weekly" | "monthly";
  startDate: string;
  endDate: string;
  timezone: string;
  agentId?: string;
  verticals?: string[];
  sources?: string[];
}

export interface WorkerResult {
  jobId: string;
  workerId: string;
  status: "success" | "partial" | "failed";
  retryCount: number;
  actionUrl: string;
  leadCandidate?: LeadCandidate;
  evidence?: Evidence[];
  error?: string;
  durationMs?: number;
}

export interface LeadCandidate {
  externalId?: string;
  source: string;
  vertical: string;
  companyName: string;
  contactName?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  linkedinUrl?: string;
  facebookUrl?: string;
  mapUrl?: string;
  rawData?: Record<string, unknown>;
}

export interface Evidence {
  type: "screenshot" | "html" | "api_response" | "document" | "review";
  url?: string;
  snippet?: string;
  capturedAt: string;
}

// ─── Job Dispatchers ────────────────────────────────────────────────────────

export async function dispatchDiscoveryJob(payload: DiscoveryJobPayload, opts?: { priority?: number }) {
  return discoveryQueue.add("discover", payload, {
    priority: opts?.priority ?? 5,
    jobId: `discover:${payload.runId}:${payload.source}`,
  });
}

export async function dispatchScrapeJob(payload: ScrapeJobPayload) {
  return scrapeQueue.add("scrape", payload, {
    jobId: `scrape:${payload.runId}:${Date.now()}`,
  });
}

export async function dispatchVerificationJob(payload: VerificationJobPayload) {
  return verificationQueue.add("verify", payload, {
    jobId: `verify:${payload.leadId}`,
    priority: 3,
  });
}

export async function dispatchScoringJob(payload: LeadScoringJobPayload) {
  return leadScoringQueue.add("score", payload, {
    jobId: `score:${payload.leadId}`,
    priority: 4,
  });
}

export async function dispatchEmailJob(payload: EmailJobPayload, delay?: number) {
  return emailQueue.add("send_email", payload, {
    delay,
    jobId: `email:${payload.leadId}:${Date.now()}`,
  });
}

export async function dispatchReportJob(payload: ReportJobPayload) {
  return reportQueue.add("generate_report", payload, {
    jobId: `report:${payload.reportJobId}`,
    priority: 1,
  });
}

// ─── Queue Health ────────────────────────────────────────────────────────────

export async function getQueueStats() {
  const allQueues = [
    discoveryQueue, scrapeQueue, verificationQueue,
    leadScoringQueue, emailQueue, taskRoutingQueue, reportQueue, selfHealingQueue
  ];

  const stats = await Promise.all(
    allQueues.map(async (q) => ({
      name: q.name,
      waiting:    await q.getWaitingCount(),
      active:     await q.getActiveCount(),
      completed:  await q.getCompletedCount(),
      failed:     await q.getFailedCount(),
      delayed:    await q.getDelayedCount(),
    }))
  );

  return stats;
}

const queueMap: Record<QueueName, Queue> = {
  [QUEUE_NAMES.DISCOVERY_JOBS]: discoveryQueue,
  [QUEUE_NAMES.WORKER_SCRAPE_JOBS]: scrapeQueue,
  [QUEUE_NAMES.VERIFICATION_JOBS]: verificationQueue,
  [QUEUE_NAMES.LEAD_SCORING_JOBS]: leadScoringQueue,
  [QUEUE_NAMES.EMAIL_JOBS]: emailQueue,
  [QUEUE_NAMES.TASK_ROUTING_JOBS]: taskRoutingQueue,
  [QUEUE_NAMES.REPORT_JOBS]: reportQueue,
  [QUEUE_NAMES.SELF_HEALING]: selfHealingQueue,
};

export async function retryFailedJobs(queueName: QueueName) {
  const queue = queueMap[queueName];
  if (!queue) throw new Error(`Unknown queue: ${queueName}`);
  const failedJobs = await queue.getFailed();
  const results = await Promise.allSettled(
    failedJobs.map((job: Job) => job.retry())
  );
  return { retriedCount: results.filter(r => r.status === "fulfilled").length };
}
