// apps/web/src/pages/api/jobs/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { getQueueStats } from "@asm/queue";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const { runId, status, workerId, page = "1", limit = "25" } = req.query;

  const where: Record<string, unknown> = {};
  if (runId)    where.runId    = runId;
  if (status)   where.status   = status;
  if (workerId) where.workerId = workerId;

  const [jobs, total, queueStats] = await Promise.all([
    prisma.workerJob.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (parseInt(page as string) - 1) * parseInt(limit as string),
      take: parseInt(limit as string),
      include: {
        lead: { select: { companyName: true, status: true } },
      },
    }),
    prisma.workerJob.count({ where }),
    getQueueStats(),
  ]);

  return res.status(200).json({
    data: jobs,
    pagination: { page: parseInt(page as string), limit: parseInt(limit as string), total },
    queueStats,
  });
}

export default withAuth(handler, { permission: "run:read" });
