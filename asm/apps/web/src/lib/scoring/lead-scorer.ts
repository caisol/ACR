// apps/web/src/lib/scoring/lead-scorer.ts
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// ─── Scoring Weights (adjustable via self-learning) ───────────────────────────

const DEFAULT_WEIGHTS = {
  sellability: 0.25,
  urgency: 0.20,
  pain: 0.20,
  contactability: 0.20,
  timeToCash: 0.15,
};

// ─── Main Scorer ──────────────────────────────────────────────────────────────

export async function scoreLead(leadId: string, agentId?: string): Promise<{
  scoreTotal: number;
  dimensions: Record<string, number>;
}> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error(`Lead ${leadId} not found`);

  const dimensions = {
    sellability: scoreSellability(lead),
    urgency:     scoreUrgency(lead),
    pain:        scorePain(lead),
    contactability: scoreContactability(lead),
    timeToCash:  scoreTimeToCash(lead),
  };

  const weights = await getWeights(lead.vertical);
  const scoreTotal = Math.round(
    Object.entries(dimensions).reduce((sum, [dim, val]) => {
      return sum + val * (weights[dim as keyof typeof weights] ?? 0.2);
    }, 0)
  );

  // Persist scores
  await prisma.lead.update({
    where: { id: leadId },
    data: {
      scoreSellability:    dimensions.sellability,
      scoreUrgency:        dimensions.urgency,
      scorePain:           dimensions.pain,
      scoreContactability: dimensions.contactability,
      scoreTimeToCash:     dimensions.timeToCash,
      scoreTotal,
      status: "SCORED",
    },
  });

  await prisma.agentActionLog.create({
    data: {
      leadId,
      agentId,
      action: "lead_scored",
      status: "SUCCESS",
      output: { scoreTotal, dimensions },
    },
  });

  return { scoreTotal, dimensions };
}

// ─── Dimension Scorers ────────────────────────────────────────────────────────

function scoreSellability(lead: Record<string, unknown>): number {
  let score = 50;

  // Has website → indicative of real business
  if (lead.website) score += 10;

  // Has email → directly reachable
  if (lead.email) score += 15;

  // Has LinkedIn → B2B signal
  if (lead.linkedinUrl) score += 10;

  // Has phone → high-intent
  if (lead.phone) score += 8;

  // Evidence quality
  const evidence = (lead.evidence as unknown[]) ?? [];
  if (evidence.length >= 3) score += 7;

  return Math.min(100, score);
}

function scoreUrgency(lead: Record<string, unknown>): number {
  let score = 40;

  // Recent reviews / signals
  const rawData = (lead.rawData as Record<string, unknown>) ?? {};
  const reviewCount = Number(rawData.reviewCount ?? 0);
  const recentActivity = rawData.lastActivity ? 
    (Date.now() - new Date(rawData.lastActivity as string).getTime()) / 86400000 < 30 : false;

  if (recentActivity) score += 20;
  if (reviewCount > 50) score += 15;

  // Vertical urgency overrides
  const urgentVerticals = ["restaurants", "law_firms", "medical", "real_estate", "hvac", "plumbing"];
  if (urgentVerticals.includes(lead.vertical as string)) score += 15;

  return Math.min(100, score);
}

function scorePain(lead: Record<string, unknown>): number {
  let score = 40;
  const rawData = (lead.rawData as Record<string, unknown>) ?? {};

  // Low reviews → pain signal
  const rating = Number(rawData.rating ?? 5);
  if (rating < 3.5) score += 25;
  else if (rating < 4.0) score += 15;

  // Missing web presence
  if (!lead.website) score += 15;
  if (!lead.linkedinUrl) score += 5;

  // Old Google listing (no updates)
  if (rawData.claimed === false) score += 15;

  return Math.min(100, score);
}

function scoreContactability(lead: Record<string, unknown>): number {
  let score = 0;

  if (lead.email)      score += 40;
  if (lead.phone)      score += 30;
  if (lead.linkedinUrl) score += 20;
  if (lead.facebookUrl) score += 10;

  return Math.min(100, score);
}

function scoreTimeToCash(lead: Record<string, unknown>): number {
  let score = 50;

  // Direct contact = faster close
  if (lead.email && lead.phone) score += 20;

  // Small business = less bureaucracy
  const rawData = (lead.rawData as Record<string, unknown>) ?? {};
  const employeeCount = Number(rawData.employeeCount ?? 0);
  if (employeeCount > 0 && employeeCount < 50) score += 15;

  // Local = easier to meet
  if (lead.city && lead.state) score += 10;

  return Math.min(100, score);
}

// ─── Weight Loader (self-learning: weights update from DB) ───────────────────

async function getWeights(vertical: string): Promise<typeof DEFAULT_WEIGHTS> {
  // Future: load from a ScoringWeights model per vertical
  // For now, use defaults
  return DEFAULT_WEIGHTS;
}

// ─── Batch Scorer ─────────────────────────────────────────────────────────────

export async function batchScoreLeads(
  leadIds: string[],
  agentId?: string
): Promise<{ scored: number; failed: number }> {
  let scored = 0, failed = 0;

  for (const leadId of leadIds) {
    try {
      await scoreLead(leadId, agentId);
      scored++;
    } catch (err) {
      failed++;
      await prisma.agentActionLog.create({
        data: {
          leadId,
          agentId,
          action: "lead_score_failed",
          status: "FAILURE",
          retryCount: 0,
          errorMsg: err instanceof Error ? err.message : "Unknown error",
        },
      });
    }
  }

  return { scored, failed };
}
