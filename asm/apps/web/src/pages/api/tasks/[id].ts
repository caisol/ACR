// apps/web/src/pages/api/tasks/[id].ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  const task = await prisma.task.findUnique({
    where: { id: id as string },
    include: {
      lead: { select: { companyName: true, vertical: true } },
      assignedTo: { select: { name: true, email: true } },
    },
  });

  if (!task) return res.status(404).json({ error: "Task not found" });

  if (req.method === "GET") return res.status(200).json(task);

  if (req.method === "PATCH") {
    const { status, assignedToId, notes, priority } = req.body;

    const updated = await prisma.task.update({
      where: { id: id as string },
      data: {
        ...(status && { status, ...(status === "COMPLETED" ? { completedAt: new Date() } : {}) }),
        ...(assignedToId !== undefined && { assignedToId }),
        ...(notes !== undefined && { notes }),
        ...(priority !== undefined && { priority }),
      },
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        leadId: task.leadId ?? undefined,
        action: "task_updated",
        status: "SUCCESS",
        output: { taskId: id, updates: { status, assignedToId, priority } },
      },
    });

    return res.status(200).json(updated);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "lead:read" });
