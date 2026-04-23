import { NextApiRequest, NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const WORKER_SECRET = process.env.WORKER_SECRET || "dev-secret-123";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const incomingSecret = req.headers["x-worker-secret"];

    if (!incomingSecret || incomingSecret !== WORKER_SECRET) {
      return res.status(401).json({ error: "Unauthorized worker" });
    }

    const {
      jobId,
      status,
      leadCandidate,
      evidence,
      error,
      durationMs,
      runId,
      policyId,
    } = req.body;

    console.log("📥 CALLBACK:", {
      jobId,
      status,
      hasLead: !!leadCandidate,
      runId,
      policyId,
    });

    // 🧠 ALWAYS CREATE LEAD IF ANY SIGNAL EXISTS
    if (leadCandidate) {
      const lead = await prisma.lead.create({
        data: {
          source: leadCandidate.source || "unknown",
          vertical: leadCandidate.vertical || "unknown",

          companyName:
            leadCandidate.companyName ||
            leadCandidate.company_name ||
            "Unknown Lead",

          externalId:
            leadCandidate.externalId ||
            leadCandidate.external_id ||
            null,

          contactName:
            leadCandidate.contactName ||
            leadCandidate.contact_name ||
            null,

          email: leadCandidate.email || null,
          phone: leadCandidate.phone || null,
          website: leadCandidate.website || null,

          address: leadCandidate.address || null,
          city: leadCandidate.city || null,
          state: leadCandidate.state || null,
          country: leadCandidate.country || "US",

          linkedinUrl:
            leadCandidate.linkedinUrl ||
            leadCandidate.linkedin_url ||
            null,

          facebookUrl:
            leadCandidate.facebookUrl ||
            leadCandidate.facebook_url ||
            null,

          mapUrl:
            leadCandidate.mapUrl ||
            leadCandidate.map_url ||
            null,

          status: "CANDIDATE",

          evidence: evidence || [],
          rawData:
            leadCandidate.rawData ||
            leadCandidate.raw_data ||
            {},

          runId: runId || null,
          policyId: policyId || null,
        },
      });

      console.log("✅ LEAD SAVED:", lead.id);
    } else {
      console.log("⚠️ NO LEAD CANDIDATE:", {
        jobId,
        status,
        error,
        durationMs,
      });
    }

    return res.status(200).json({ ok: true });

  } catch (err) {
    console.error("❌ CALLBACK ERROR:", err);
    return res.status(500).json({ error: "callback failed" });
  }
}