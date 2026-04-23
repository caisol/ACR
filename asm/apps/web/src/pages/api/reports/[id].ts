// apps/web/src/pages/api/reports/[id].ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const { id } = req.query;

  const report = await prisma.reportJob.findUnique({
    where: { id: id as string },
    include: { requestedByUser: { select: { name: true, email: true } } },
  });

  if (!report) return res.status(404).json({ error: "Report not found" });

  return res.status(200).json(report);
}

export default withAuth(handler, { permission: "report:read" });
