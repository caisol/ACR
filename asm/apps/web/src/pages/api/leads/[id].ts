// apps/web/src/pages/api/leads/[id].ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { dispatchVerificationJob, dispatchScoringJob, dispatchEmailJob } from "@asm/queue";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  const lead = await prisma.lead.findUnique({
    where: { id: id as string },
    include: {
      emailEvents: { orderBy: { createdAt: "desc" } },
      tasks: { orderBy: { createdAt: "desc" } },
      actionLogs: { orderBy: { createdAt: "desc" }, take: 50 },
      workerJobs: { orderBy: { createdAt: "desc" }, take: 10 },
      run: true,
    },
  });

  if (!lead) return res.status(404).json({ error: "Lead not found" });

  if (req.method === "GET") {
    return res.status(200).json(lead);
  }

  if (req.method === "PATCH") {
    const { status, notes } = req.body;
    const updated = await prisma.lead.update({
      where: { id: id as string },
      data: { ...(status && { status }), ...(notes && { notes }) },
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        leadId: id as string,
        action: "manual_update",
        status: "SUCCESS",
        input: req.body,
        output: { status: updated.status },
      },
    });

    return res.status(200).json(updated);
  }

  // POST /api/leads/:id/actions
  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "lead:read" });
