// apps/web/src/pages/api/runs/[id].ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  const run = await prisma.run.findUnique({
    where: { id: id as string },
    include: {
      policy: true,
      agent: { select: { id: true, name: true, lifecycle: true } },
      _count: { select: { leads: true, tasks: true, workerJobs: true, actionLogs: true } },
    },
  });

  if (!run) return res.status(404).json({ error: "Run not found" });

  if (req.method === "GET") {
    // Also get action logs for this run
    const actionLogs = await prisma.agentActionLog.findMany({
      where: { runId: id as string },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.status(200).json({ ...run, actionLogs });
  }

  if (req.method === "DELETE") {
    // Cancel a running job
    if (!["PENDING", "RUNNING"].includes(run.status)) {
      return res.status(400).json({ error: `Cannot cancel a run with status ${run.status}` });
    }

    const updated = await prisma.run.update({
      where: { id: id as string },
      data: { status: "CANCELLED", completedAt: new Date() },
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        runId: id as string,
        action: "run_cancelled",
        status: "SUCCESS",
        output: { cancelledBy: req.user!.email },
      },
    });

    return res.status(200).json(updated);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "run:read" });
