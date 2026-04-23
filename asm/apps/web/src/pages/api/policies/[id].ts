// apps/web/src/pages/api/policies/[id].ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  const policy = await prisma.adminPolicy.findUnique({
    where: { id: id as string },
    include: {
      spendControls: true,
      _count: { select: { runs: true } },
    },
  });

  if (!policy) return res.status(404).json({ error: "Policy not found" });

  if (req.method === "GET") return res.status(200).json(policy);

  if (req.method === "PATCH") {
    const allowedFields = [
      "name", "description", "dorkTemplate", "maxLeadsPerRun",
      "maxCostPerRun", "dailySpendCap", "stopLossAmount",
      "minScoreToEmail", "priority", "cronSchedule", "status", "metadata",
    ];

    const updates: Record<string, unknown> = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }

    const updated = await prisma.adminPolicy.update({
      where: { id: id as string },
      data: updates,
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        action: "policy_updated",
        status: "SUCCESS",
        output: { policyId: id, updates },
      },
    });

    return res.status(200).json(updated);
  }

  if (req.method === "DELETE") {
    // Soft delete: set status to DISABLED
    const updated = await prisma.adminPolicy.update({
      where: { id: id as string },
      data: { status: "DISABLED" },
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        action: "policy_disabled",
        status: "SUCCESS",
        output: { policyId: id },
      },
    });

    return res.status(200).json(updated);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "policy:read" });
