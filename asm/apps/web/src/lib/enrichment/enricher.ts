// apps/web/src/lib/enrichment/enricher.ts
/**
 * Lead Enrichment Service
 * Called after verification to fill in missing contact data
 * from website scraping and public APIs.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export interface EnrichmentResult {
  email?: string;
  contactName?: string;
  phone?: string;
  linkedinUrl?: string;
  enriched: string[];   // list of fields successfully enriched
  skipped: string[];    // list of fields that couldn't be enriched
}

export async function enrichLead(
  leadId: string,
  agentId?: string
): Promise<EnrichmentResult> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw new Error(`Lead ${leadId} not found`);

  const result: EnrichmentResult = { enriched: [], skipped: [] };
  const updates: Record<string, unknown> = {};

  // ── Email from website ──────────────────────────────────────────────────
  if (!lead.email && lead.website) {
    const email = await extractEmailFromWebsite(lead.website);
    if (email) {
      updates.email = email;
      result.email = email;
      result.enriched.push("email");
    } else {
      result.skipped.push("email");
    }
  }

  // ── Contact name from website ──────────────────────────────────────────
  if (!lead.contactName && lead.website) {
    const name = await extractContactFromWebsite(lead.website);
    if (name) {
      updates.contactName = name;
      result.contactName = name;
      result.enriched.push("contactName");
    } else {
      result.skipped.push("contactName");
    }
  }

  // ── LinkedIn from company name ─────────────────────────────────────────
  if (!lead.linkedinUrl && lead.companyName) {
    const li = buildLinkedInSearchUrl(lead.companyName, lead.city ?? "");
    updates.linkedinUrl = li;
    result.linkedinUrl = li;
    result.enriched.push("linkedinUrl");
  }

  if (Object.keys(updates).length > 0) {
    await prisma.lead.update({
      where: { id: leadId },
      data: { ...updates, status: "ENRICHED" },
    });
  }

  await prisma.agentActionLog.create({
    data: {
      leadId,
      agentId,
      action: "lead_enriched",
      status: result.enriched.length > 0 ? "SUCCESS" : "SKIPPED",
      output: { enriched: result.enriched, skipped: result.skipped },
    },
  });

  return result;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function extractEmailFromWebsite(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASMBot/1.0)" },
    });
    if (!res.ok) return null;
    const html = await res.text();

    // Extract email from mailto: links and plain text
    const patterns = [
      /mailto:([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi,
      /\b([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})\b/g,
    ];

    const blocked = ["example.com", "sentry.io", "wix.com", "wordpress.com",
                     "squarespace.com", "noreply", "no-reply", "support@"];

    for (const pattern of patterns) {
      const matches = html.match(pattern);
      if (!matches) continue;
      for (const raw of matches) {
        const email = raw.replace("mailto:", "").toLowerCase().trim();
        if (blocked.some(b => email.includes(b))) continue;
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return email;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function extractContactFromWebsite(url: string): Promise<string | null> {
  try {
    const res = await fetch(`${url}/about`, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ASMBot/1.0)" },
    });
    if (!res.ok) return null;
    const html = await res.text();

    // Look for common contact page patterns
    const patterns = [
      /<h[1-3][^>]*>([A-Z][a-z]+ [A-Z][a-z]+)<\/h[1-3]>/,
      /Owner:\s*([A-Z][a-z]+ [A-Z][a-z]+)/,
      /Founder:\s*([A-Z][a-z]+ [A-Z][a-z]+)/,
      /CEO:\s*([A-Z][a-z]+ [A-Z][a-z]+)/,
      /President:\s*([A-Z][a-z]+ [A-Z][a-z]+)/,
    ];

    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match?.[1]) return match[1].trim();
    }
    return null;
  } catch {
    return null;
  }
}

function buildLinkedInSearchUrl(companyName: string, city: string): string {
  const q = encodeURIComponent(`${companyName} ${city}`);
  return `https://www.linkedin.com/search/results/companies/?keywords=${q}`;
}
