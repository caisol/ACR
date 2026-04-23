// apps/web/src/pages/api/policies/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const policies = await prisma.adminPolicy.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { runs: true } },
        spendControls: { where: { isTripped: true } },
      },
    });
    return res.status(200).json(policies);
  }

  if (req.method === "POST") {
    const {
      name, description, vertical, source, dorkTemplate,
      maxLeadsPerRun, maxCostPerRun, dailySpendCap, stopLossAmount,
      minScoreToEmail, priority, cronSchedule, metadata,
    } = req.body;

    if (!name || !vertical || !source || !dorkTemplate) {
      return res.status(400).json({ error: "name, vertical, source, dorkTemplate are required" });
    }

    const policy = await prisma.adminPolicy.create({
      data: {
        name, description, vertical, source, dorkTemplate,
        maxLeadsPerRun: maxLeadsPerRun ?? 50,
        maxCostPerRun: maxCostPerRun ?? 10,
        dailySpendCap: dailySpendCap ?? 100,
        stopLossAmount: stopLossAmount ?? 500,
        minScoreToEmail: minScoreToEmail ?? 60,
        priority: priority ?? 5,
        cronSchedule,
        metadata,
      },
    });

    // Auto-create spend controls
    await prisma.spendControl.createMany({
      data: [
        { policyId: policy.id, type: "DAILY_CAP", limitAmount: policy.dailySpendCap, period: "daily" },
        { policyId: policy.id, type: "STOP_LOSS", limitAmount: policy.stopLossAmount },
        { policyId: policy.id, type: "PER_RUN_CAP", limitAmount: policy.maxCostPerRun },
      ],
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        action: "policy_created",
        status: "SUCCESS",
        output: { policyId: policy.id, name, source, vertical },
      },
    });

    return res.status(201).json(policy);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "policy:read" });
