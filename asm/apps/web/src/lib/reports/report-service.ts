// apps/web/src/lib/reports/report-service.ts
import { PrismaClient } from "@prisma/client";
import { fromZonedTime, toZonedTime, format } from "date-fns-tz";

const prisma = new PrismaClient();

export interface ReportResult {
  meta: {
    type: string;
    startDate: string;
    endDate: string;
    timezone: string;
    generatedAt: string;
    durationMs: number;
  };
  summary: {
    leadsDiscovered: number;
    leadsVerified: number;
    leadsScored: number;
    emailsSent: number;
    emailsDelivered: number;
    emailsOpened: number;
    emailsClicked: number;
    emailsReplied: number;
    emailsFailed: number;
    tasksCreated: number;
    totalRetries: number;
    totalFailures: number;
    conversions: number;
    totalRevenue: number;
    totalCost: number;
    roi: number;
  };
  byAgent: AgentReport[];
  bySource: SourceReport[];
  byVertical: VerticalReport[];
  retryBreakdown: RetryReport[];
  topLeads: TopLead[];
  hourlyActivity?: HourlyActivity[];
}

interface AgentReport {
  agentId: string;
  agentName: string;
  lifecycle: string;
  leadsDiscovered: number;
  emailsSent: number;
  conversions: number;
  revenue: number;
  cost: number;
  roi: number;
  retries: number;
  failures: number;
}

interface SourceReport {
  source: string;
  leadsDiscovered: number;
  verifiedLeads: number;
  emailsSent: number;
  conversions: number;
  cost: number;
  revenuePerLead: number;
  costPerLead: number;
}

interface VerticalReport {
  vertical: string;
  leadsDiscovered: number;
  avgScore: number;
  emailsSent: number;
  replyRate: number;
  conversionRate: number;
}

interface RetryReport {
  action: string;
  totalRetries: number;
  successAfterRetry: number;
  failedAfterRetry: number;
}

interface TopLead {
  id: string;
  companyName: string;
  vertical: string;
  source: string;
  scoreTotal: number;
  status: string;
  createdAt: string;
}

interface HourlyActivity {
  hour: string;
  leadsDiscovered: number;
  emailsSent: number;
  failures: number;
}

// ─── Same-Day Report ───────────────────────────────────────────────────────────

export async function generateSameDayReport(timezone = "America/Chicago"): Promise<ReportResult> {
  const now = new Date();
  const todayInTz = toZonedTime(now, timezone);
  const startOfDay = new Date(todayInTz);
  startOfDay.setHours(0, 0, 0, 0);
  const startUtc = fromZonedTime(startOfDay, timezone);

  return generateReport({
    type: "same_day",
    startDate: startUtc,
    endDate: now,
    timezone,
    includeHourly: true,
  });
}

// ─── Custom Range Report ──────────────────────────────────────────────────────

export async function generateCustomRangeReport(opts: {
  startDate: string;
  endDate: string;
  timezone?: string;
  agentId?: string;
  verticals?: string[];
  sources?: string[];
}): Promise<ReportResult> {
  const tz = opts.timezone ?? "America/Chicago";
  const start = fromZonedTime(new Date(opts.startDate), tz);
  const end = fromZonedTime(new Date(opts.endDate), tz);

  return generateReport({
    type: "custom_range",
    startDate: start,
    endDate: end,
    timezone: tz,
    agentId: opts.agentId,
    verticals: opts.verticals,
    sources: opts.sources,
    includeHourly: false,
  });
}

// ─── Core Report Engine ───────────────────────────────────────────────────────

async function generateReport(opts: {
  type: string;
  startDate: Date;
  endDate: Date;
  timezone: string;
  agentId?: string;
  verticals?: string[];
  sources?: string[];
  includeHourly?: boolean;
}): Promise<ReportResult> {
  const t0 = Date.now();
  const dateRange = { gte: opts.startDate, lte: opts.endDate };

  const leadWhere: Record<string, unknown> = { createdAt: dateRange };
  if (opts.verticals?.length) leadWhere.vertical = { in: opts.verticals };
  if (opts.sources?.length) leadWhere.source = { in: opts.sources };

  const runWhere: Record<string, unknown> = { createdAt: dateRange };
  if (opts.agentId) runWhere.agentId = opts.agentId;

  // ── Core counts ───────────────────────────────────────────────────────────

  const [
    leadsDiscovered,
    leadsVerified,
    leadsScored,
    taskCount,
    actionStats,
    emailStats,
    runStats,
  ] = await Promise.all([
    prisma.lead.count({ where: leadWhere }),
    prisma.lead.count({ where: { ...leadWhere, status: { in: ["VERIFIED", "ENRICHED", "SCORED", "OUTREACH_QUEUED", "OUTREACH_SENT", "REPLIED", "CONVERTED"] } } }),
    prisma.lead.count({ where: { ...leadWhere, scoreTotal: { not: null } } }),
    prisma.task.count({ where: { createdAt: dateRange } }),
    prisma.agentActionLog.groupBy({
      by: ["status"],
      where: { createdAt: dateRange },
      _count: { id: true },
      _sum: { retryCount: true },
    }),
    prisma.emailEvent.groupBy({
      by: ["status"],
      where: { createdAt: dateRange },
      _count: { id: true },
    }),
    prisma.run.aggregate({
      where: runWhere,
      _sum: { totalRevenue: true, totalCost: true, emailsSent: true },
      _count: { id: true },
    }),
  ]);

  // ── Action summary ────────────────────────────────────────────────────────

  const successCount = actionStats.find(s => s.status === "SUCCESS")?._count.id ?? 0;
  const failureCount = actionStats.find(s => s.status === "FAILURE")?._count.id ?? 0;
  const totalRetries = actionStats.reduce((acc, s) => acc + (s._sum.retryCount ?? 0), 0);

  // ── Email summary ─────────────────────────────────────────────────────────

  const emailByStatus = Object.fromEntries(emailStats.map(e => [e.status, e._count.id]));
  const emailsSent = emailByStatus["SENT"] ?? 0;
  const emailsDelivered = emailByStatus["DELIVERED"] ?? 0;
  const emailsOpened = (emailByStatus["OPENED"] ?? 0) + (emailByStatus["CLICKED"] ?? 0) + (emailByStatus["REPLIED"] ?? 0);
  const emailsClicked = (emailByStatus["CLICKED"] ?? 0) + (emailByStatus["REPLIED"] ?? 0);
  const emailsReplied = emailByStatus["REPLIED"] ?? 0;
  const emailsFailed = emailByStatus["FAILED"] ?? 0;

  // ── Revenue ───────────────────────────────────────────────────────────────

  const totalRevenue = Number(runStats._sum.totalRevenue ?? 0);
  const totalCost = Number(runStats._sum.totalCost ?? 0);
  const roi = totalCost > 0 ? (totalRevenue - totalCost) / totalCost : 0;
  const conversions = await prisma.lead.count({ where: { ...leadWhere, status: "CONVERTED" } });

  // ── By Agent ──────────────────────────────────────────────────────────────

  const agentRuns = await prisma.run.groupBy({
    by: ["agentId"],
    where: { ...runWhere, agentId: { not: null } },
    _sum: { totalRevenue: true, totalCost: true, emailsSent: true, leadsDiscovered: true, retryCount: true },
    _count: { id: true },
  });

  const agentProfiles = await prisma.agentProfile.findMany({
    where: { id: { in: agentRuns.map(r => r.agentId!).filter(Boolean) } },
    select: { id: true, name: true, lifecycle: true },
  });

  const byAgent: AgentReport[] = agentRuns.map(r => {
    const profile = agentProfiles.find(a => a.id === r.agentId);
    const rev = Number(r._sum.totalRevenue ?? 0);
    const cost = Number(r._sum.totalCost ?? 0);
    return {
      agentId: r.agentId ?? "unknown",
      agentName: profile?.name ?? "Unknown",
      lifecycle: profile?.lifecycle ?? "UNKNOWN",
      leadsDiscovered: r._sum.leadsDiscovered ?? 0,
      emailsSent: r._sum.emailsSent ?? 0,
      conversions: 0,
      revenue: rev,
      cost,
      roi: cost > 0 ? (rev - cost) / cost : 0,
      retries: r._sum.retryCount ?? 0,
      failures: 0,
    };
  });

  // ── By Source ─────────────────────────────────────────────────────────────

  const sourceLeads = await prisma.lead.groupBy({
    by: ["source"],
    where: leadWhere,
    _count: { id: true },
    _avg: { scoreTotal: true },
  });

  const bySource: SourceReport[] = sourceLeads.map(s => ({
    source: s.source,
    leadsDiscovered: s._count.id,
    verifiedLeads: 0,
    emailsSent: 0,
    conversions: 0,
    cost: 0,
    revenuePerLead: 0,
    costPerLead: 0,
  }));

  // ── By Vertical ───────────────────────────────────────────────────────────

  const verticalLeads = await prisma.lead.groupBy({
    by: ["vertical"],
    where: leadWhere,
    _count: { id: true },
    _avg: { scoreTotal: true },
  });

  const byVertical: VerticalReport[] = verticalLeads.map(v => ({
    vertical: v.vertical,
    leadsDiscovered: v._count.id,
    avgScore: Math.round(v._avg.scoreTotal ?? 0),
    emailsSent: 0,
    replyRate: 0,
    conversionRate: 0,
  }));

  // ── Top Leads ─────────────────────────────────────────────────────────────

  const topLeadsRaw = await prisma.lead.findMany({
    where: { ...leadWhere, scoreTotal: { not: null } },
    orderBy: { scoreTotal: "desc" },
    take: 10,
    select: { id: true, companyName: true, vertical: true, source: true, scoreTotal: true, status: true, createdAt: true },
  });

  const topLeads: TopLead[] = topLeadsRaw.map(l => ({
    id: l.id,
    companyName: l.companyName,
    vertical: l.vertical,
    source: l.source,
    scoreTotal: l.scoreTotal ?? 0,
    status: l.status,
    createdAt: l.createdAt.toISOString(),
  }));

  // ── Retry Breakdown ───────────────────────────────────────────────────────

  const retryActions = await prisma.agentActionLog.groupBy({
    by: ["action"],
    where: { createdAt: dateRange, retryCount: { gt: 0 } },
    _count: { id: true },
    _sum: { retryCount: true },
  });

  const retryBreakdown: RetryReport[] = retryActions.map(r => ({
    action: r.action,
    totalRetries: r._sum.retryCount ?? 0,
    successAfterRetry: 0,
    failedAfterRetry: 0,
  }));

  // ── Hourly (same-day only) ────────────────────────────────────────────────

  let hourlyActivity: HourlyActivity[] | undefined;
  if (opts.includeHourly) {
    const hourlyLeads = await prisma.$queryRaw<{ hour: Date; count: bigint }[]>`
      SELECT date_trunc('hour', "createdAt") as hour, COUNT(*) as count
      FROM "Lead"
      WHERE "createdAt" >= ${opts.startDate} AND "createdAt" <= ${opts.endDate}
      GROUP BY 1
      ORDER BY 1
    `;

    hourlyActivity = hourlyLeads.map(h => ({
      hour: format(toZonedTime(h.hour, opts.timezone), "HH:mm", { timeZone: opts.timezone }),
      leadsDiscovered: Number(h.count),
      emailsSent: 0,
      failures: 0,
    }));
  }

  return {
    meta: {
      type: opts.type,
      startDate: opts.startDate.toISOString(),
      endDate: opts.endDate.toISOString(),
      timezone: opts.timezone,
      generatedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
    },
    summary: {
      leadsDiscovered,
      leadsVerified,
      leadsScored,
      emailsSent,
      emailsDelivered,
      emailsOpened,
      emailsClicked,
      emailsReplied,
      emailsFailed,
      tasksCreated: taskCount,
      totalRetries,
      totalFailures: failureCount,
      conversions,
      totalRevenue,
      totalCost,
      roi,
    },
    byAgent,
    bySource,
    byVertical,
    retryBreakdown,
    topLeads,
    ...(hourlyActivity ? { hourlyActivity } : {}),
  };
}
