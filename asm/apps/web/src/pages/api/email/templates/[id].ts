// apps/web/src/pages/api/email/templates/[id].ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  const template = await prisma.emailTemplate.findUnique({ where: { id: id as string } });
  if (!template) return res.status(404).json({ error: "Template not found" });

  if (req.method === "GET") return res.status(200).json(template);

  if (req.method === "PATCH") {
    const allowed = ["name", "subject", "bodyHtml", "bodyText", "minScore", "isActive", "isQuarantine", "vertical"];
    const updates: Record<string, unknown> = {};
    for (const k of allowed) {
      if (req.body[k] !== undefined) updates[k] = req.body[k];
    }
    const updated = await prisma.emailTemplate.update({ where: { id: id as string }, data: updates });
    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        action: "template_updated",
        status: "SUCCESS",
        output: { templateId: id, updates },
      },
    });
    return res.status(200).json(updated);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "email:read" });
