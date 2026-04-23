// apps/web/src/pages/api/tasks/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const { status, assignedToId, leadId, runId, page = "1", limit = "25" } = req.query;
    const where: Record<string, unknown> = {};
    if (status)       where.status       = status;
    if (assignedToId) where.assignedToId = assignedToId;
    if (leadId)       where.leadId       = leadId;
    if (runId)        where.runId        = runId;

    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
        skip: (parseInt(page as string) - 1) * parseInt(limit as string),
        take: parseInt(limit as string),
        include: {
          lead: { select: { companyName: true, vertical: true, scoreTotal: true } },
          assignedTo: { select: { name: true, email: true } },
        },
      }),
      prisma.task.count({ where }),
    ]);

    return res.status(200).json({
      data: tasks,
      pagination: { page: parseInt(page as string), limit: parseInt(limit as string), total },
    });
  }

  if (req.method === "POST") {
    const { leadId, runId, type, priority, dueAt, notes, assignedToId } = req.body;
    if (!type) return res.status(400).json({ error: "type is required" });

    const task = await prisma.task.create({
      data: {
        leadId,
        runId,
        type,
        priority: priority ?? 5,
        dueAt: dueAt ? new Date(dueAt) : undefined,
        notes,
        assignedToId,
        createdById: req.user!.id,
        status: "OPEN",
      },
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        leadId,
        runId,
        action: "task_created_manual",
        status: "SUCCESS",
        output: { taskId: task.id, type },
      },
    });

    return res.status(201).json(task);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "lead:read" });
