// apps/web/src/lib/dedup/dedup-service.ts
/**
 * Lead Deduplication Service
 * Idempotent — safe to run multiple times.
 * Checks: exact email match, fuzzy company name + city match.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function deduplicateLead(leadId: string): Promise<{
  isDuplicate: boolean;
  duplicateOfId?: string;
  reason?: string;
}> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error(`Lead ${leadId} not found`);

  // 1. Exact email match (strongest signal)
  if (lead.email) {
    const emailMatch = await prisma.lead.findFirst({
      where: {
        email: lead.email,
        id: { not: leadId },
        isDuplicate: false,
      },
      orderBy: { createdAt: "asc" }, // keep oldest
    });

    if (emailMatch) {
      await markDuplicate(leadId, emailMatch.id, "email_match");
      return { isDuplicate: true, duplicateOfId: emailMatch.id, reason: "email_match" };
    }
  }

  // 2. Same source + externalId
  if (lead.externalId) {
    const extMatch = await prisma.lead.findFirst({
      where: {
        source: lead.source,
        externalId: lead.externalId,
        id: { not: leadId },
        isDuplicate: false,
      },
    });

    if (extMatch) {
      await markDuplicate(leadId, extMatch.id, "external_id_match");
      return { isDuplicate: true, duplicateOfId: extMatch.id, reason: "external_id_match" };
    }
  }

  // 3. Company name + city fuzzy match (same vertical)
  if (lead.companyName && lead.city) {
    const nameCity = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Lead"
      WHERE id != ${leadId}
        AND "isDuplicate" = false
        AND vertical = ${lead.vertical}
        AND city = ${lead.city}
        AND similarity("companyName", ${lead.companyName}) > 0.8
      LIMIT 1
    `;

    if (nameCity.length > 0) {
      await markDuplicate(leadId, nameCity[0].id, "fuzzy_name_city_match");
      return { isDuplicate: true, duplicateOfId: nameCity[0].id, reason: "fuzzy_name_city_match" };
    }
  }

  return { isDuplicate: false };
}

async function markDuplicate(leadId: string, originalId: string, reason: string) {
  await prisma.lead.update({
    where: { id: leadId },
    data: { isDuplicate: true, duplicateOfId: originalId },
  });

  await prisma.agentActionLog.create({
    data: {
      leadId,
      action: "lead_marked_duplicate",
      status: "SKIPPED",
      output: { originalId, reason },
    },
  });
}

export async function runDedupBatch(limit = 100): Promise<{ checked: number; duplicates: number }> {
  const leads = await prisma.lead.findMany({
    where: { isDuplicate: false, status: { in: ["CANDIDATE", "VERIFIED"] } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true },
  });

  let duplicates = 0;
  for (const { id } of leads) {
    const result = await deduplicateLead(id);
    if (result.isDuplicate) duplicates++;
  }

  return { checked: leads.length, duplicates };
}
