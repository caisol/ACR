// apps/web/src/pages/api/users/[id].ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  if (req.method === "PATCH") {
    const { role, isActive, name } = req.body;

    // Prevent self-demotion
    if (id === req.user!.id && role && role !== req.user!.role) {
      return res.status(400).json({ error: "Cannot change your own role" });
    }

    const updated = await prisma.user.update({
      where: { id: id as string },
      data: {
        ...(role !== undefined && { role }),
        ...(isActive !== undefined && { isActive }),
        ...(name !== undefined && { name }),
      },
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        action: "user_updated",
        status: "SUCCESS",
        output: { targetUserId: id, updates: { role, isActive, name } },
      },
    });

    return res.status(200).json(updated);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "user:write" });
