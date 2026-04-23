// apps/web/src/pages/api/leads/[id]/actions.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { dispatchVerificationJob, dispatchScoringJob, dispatchEmailJob } from "@asm/queue";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { id } = req.query;
  const { action, reason } = req.body;

  const lead = await prisma.lead.findUnique({ where: { id: id as string } });
  if (!lead) return res.status(404).json({ error: "Lead not found" });

  let result: Record<string, unknown> = {};

  switch (action) {
    case "suppress":
      await prisma.lead.update({ where: { id: id as string }, data: { status: "SUPPRESSED", isActive: false } });
      result = { suppressed: true };
      break;

    case "unsuppress":
      await prisma.lead.update({ where: { id: id as string }, data: { status: "CANDIDATE", isActive: true } });
      result = { unsuppressed: true };
      break;

    case "re_verify":
      await dispatchVerificationJob({
        leadId: id as string,
        runId: lead.runId ?? "",
        agentId: "manual",
        fields: ["email", "phone", "website"],
      });
      result = { queued: "verification" };
      break;

    case "re_score":
      await dispatchScoringJob({
        leadId: id as string,
        runId: lead.runId ?? "",
        agentId: "manual",
        forceRescore: true,
      });
      result = { queued: "scoring" };
      break;

    case "send_email":
      if (!lead.email) return res.status(400).json({ error: "Lead has no email address" });
      await dispatchEmailJob({
        leadId: id as string,
        runId: lead.runId ?? "",
        agentId: "manual",
      });
      result = { queued: "email" };
      break;

    case "mark_converted":
      await prisma.lead.update({ where: { id: id as string }, data: { status: "CONVERTED" } });
      result = { converted: true };
      break;

    default:
      return res.status(400).json({ error: `Unknown action: ${action}` });
  }

  await prisma.agentActionLog.create({
    data: {
      userId: req.user!.id,
      leadId: id as string,
      action: `manual_${action}`,
      status: "SUCCESS",
      output: { ...result, reason },
    },
  });

  return res.status(200).json({ success: true, action, ...result });
}

export default withAuth(handler, { permission: "lead:write" });
