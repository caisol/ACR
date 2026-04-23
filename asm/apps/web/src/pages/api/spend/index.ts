// apps/web/src/pages/api/spend/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const controls = await prisma.spendControl.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        policy: { select: { name: true, vertical: true, source: true } },
      },
    });
    return res.status(200).json(controls);
  }

  // POST /api/spend/reset — reset a tripped control
  if (req.method === "POST") {
    const { controlId } = req.body;
    if (!controlId) return res.status(400).json({ error: "controlId is required" });

    const control = await prisma.spendControl.findUnique({ where: { id: controlId } });
    if (!control) return res.status(404).json({ error: "Control not found" });

    const updated = await prisma.spendControl.update({
      where: { id: controlId },
      data: { isTripped: false, trippedAt: null, spentAmount: 0, resetAt: new Date() },
    });

    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        action: "spend_control_reset",
        status: "SUCCESS",
        output: { controlId, type: control.type, resetBy: req.user!.email },
      },
    });

    return res.status(200).json(updated);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "spend:read" });
