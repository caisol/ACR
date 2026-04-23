// apps/web/src/pages/api/revenue/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { recordRevenue } from "@/lib/spend/tracker";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  // GET — summary of revenue by agent and source
  if (req.method === "GET") {
    const { agentId, since } = req.query;
    const dateFilter = since ? { gte: new Date(since as string) } : undefined;

    const [agentRevenue, runRevenue] = await Promise.all([
      prisma.agentProfile.findMany({
        select: {
          id: true, name: true, lifecycle: true,
          totalRevenue: true, totalCost: true, roi: true,
        },
        orderBy: { totalRevenue: "desc" },
      }),
      prisma.run.groupBy({
        by: ["agentId"],
        where: { ...(dateFilter ? { createdAt: dateFilter } : {}), agentId: { not: null } },
        _sum: { totalRevenue: true, totalCost: true, emailsSent: true },
        _count: { id: true },
      }),
    ]);

    return res.status(200).json({ agentRevenue, runRevenue });
  }

  // POST — manually record a revenue event (e.g., when a deal closes)
  if (req.method === "POST") {
    const { leadId, agentId, runId, amount, reason = "manual_close" } = req.body;

    if (!amount || isNaN(Number(amount))) {
      return res.status(400).json({ error: "amount is required and must be a number" });
    }

    await recordRevenue({ leadId, agentId, runId, amount: Number(amount), reason });

    // Mark lead as converted
    if (leadId) {
      await prisma.lead.update({
        where: { id: leadId },
        data: { status: "CONVERTED" },
      });
    }

    return res.status(200).json({ recorded: true, amount: Number(amount) });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "spend:write" });
