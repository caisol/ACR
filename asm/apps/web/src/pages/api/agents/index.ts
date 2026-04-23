// apps/web/src/pages/api/agents/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const agents = await prisma.agentProfile.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        performanceLogs: {
          orderBy: { date: "desc" },
          take: 7,
        },
        _count: { select: { runs: true, actionLogs: true } },
      },
    });
    return res.status(200).json(agents);
  }

  if (req.method === "POST") {
    const { name, description, skills, sourceAccess, verticals, spendCap, stopLoss } = req.body;

    if (!name || !skills || !sourceAccess) {
      return res.status(400).json({ error: "name, skills, sourceAccess are required" });
    }

    const agent = await prisma.agentProfile.create({
      data: {
        name,
        description,
        skills,
        sourceAccess,
        verticals: verticals ?? [],
        spendCap: spendCap ?? 500,
        stopLoss: stopLoss ?? 200,
        lifecycle: "CANDIDATE",
      },
    });

    await prisma.agentActionLog.create({
      data: {
        agentId: agent.id,
        userId: req.user!.id,
        action: "agent_created",
        status: "SUCCESS",
        output: { agentId: agent.id, lifecycle: "CANDIDATE" },
      },
    });

    return res.status(201).json(agent);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "agent:read" });
