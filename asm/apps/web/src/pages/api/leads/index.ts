// apps/web/src/pages/api/leads/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { dispatchVerificationJob, dispatchScoringJob } from "@asm/queue";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const {
      status, vertical, source, runId, agentId,
      minScore, page = "1", limit = "25", sortBy = "createdAt", order = "desc"
    } = req.query;

    const where: Record<string, unknown> = { isDuplicate: false };
    if (status) where.status = status;
    if (vertical) where.vertical = vertical;
    if (source) where.source = source;
    if (runId) where.runId = runId;
    if (minScore) where.scoreTotal = { gte: parseInt(minScore as string) };

    const [leads, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        orderBy: { [sortBy as string]: order },
        skip: (parseInt(page as string) - 1) * parseInt(limit as string),
        take: parseInt(limit as string),
        include: {
          _count: { select: { emailEvents: true, tasks: true, actionLogs: true } },
        },
      }),
      prisma.lead.count({ where }),
    ]);

    return res.status(200).json({
      data: leads,
      pagination: { page: parseInt(page as string), limit: parseInt(limit as string), total },
    });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "lead:read" });
