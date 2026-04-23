// apps/web/src/pages/api/sources/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { reweightSourcePriority } from "@/lib/system/self-healing";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    const sources = await prisma.sourceHealth.findMany({
      orderBy: [{ isSuppressed: "asc" }, { priority: "desc" }],
    });
    return res.status(200).json(sources);
  }

  // POST /api/sources — unsuppress a source
  if (req.method === "POST") {
    const { source, action } = req.body;
    if (!source) return res.status(400).json({ error: "source is required" });

    if (action === "unsuppress") {
      const updated = await prisma.sourceHealth.update({
        where: { source },
        data: {
          isSuppressed: false,
          suppressedAt: null,
          suppressReason: null,
          failureCount: 0,
        },
      });

      await prisma.agentActionLog.create({
        data: {
          userId: req.user!.id,
          action: "source_unsuppressed",
          status: "SUCCESS",
          output: { source, unsuppressedBy: req.user!.email },
        },
      });

      return res.status(200).json(updated);
    }

    if (action === "reweight") {
      await reweightSourcePriority();
      return res.status(200).json({ message: "Source priorities reweighted" });
    }

    return res.status(400).json({ error: "Unknown action" });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "policy:read" });
