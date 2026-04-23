// apps/web/src/pages/api/agents/[id]/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  const agent = await prisma.agentProfile.findUnique({
    where: { id: id as string },
    include: {
      performanceLogs: { orderBy: { date: "desc" }, take: 30 },
      _count: { select: { runs: true, actionLogs: true, workerJobs: true } },
    },
  });

  if (!agent) return res.status(404).json({ error: "Agent not found" });

  if (req.method === "GET") return res.status(200).json(agent);

  if (req.method === "PATCH") {
    const { name, description, skills, sourceAccess, verticals, spendCap, stopLoss, promptConfig } = req.body;

    const updated = await prisma.agentProfile.update({
      where: { id: id as string },
      data: {
        ...(name && { name }),
        ...(description && { description }),
        ...(skills && { skills }),
        ...(sourceAccess && { sourceAccess }),
        ...(verticals && { verticals }),
        ...(spendCap && { spendCap }),
        ...(stopLoss && { stopLoss }),
        ...(promptConfig && { promptConfig }),
      },
    });

    await prisma.agentActionLog.create({
      data: {
        agentId: id as string,
        userId: req.user!.id,
        action: "agent_updated",
        status: "SUCCESS",
        output: { updates: req.body },
      },
    });

    return res.status(200).json(updated);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "agent:read" });
