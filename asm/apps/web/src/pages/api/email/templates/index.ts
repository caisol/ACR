// apps/web/src/pages/api/email/templates/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const templates = await prisma.emailTemplate.findMany({
      orderBy: [{ replyRate: "desc" }, { createdAt: "desc" }],
    });
    return res.status(200).json(templates);
  }

  if (req.method === "POST") {
    const { name, vertical, subject, bodyHtml, bodyText, minScore } = req.body;
    if (!name || !subject || !bodyHtml) {
      return res.status(400).json({ error: "name, subject, bodyHtml are required" });
    }
    const template = await prisma.emailTemplate.create({
      data: { name, vertical, subject, bodyHtml, bodyText, minScore: minScore ?? 50 },
    });
    await prisma.agentActionLog.create({
      data: {
        userId: req.user!.id,
        action: "template_created",
        status: "SUCCESS",
        output: { templateId: template.id, name },
      },
    });
    return res.status(201).json(template);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "email:read" });
