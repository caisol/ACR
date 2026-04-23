// apps/web/src/pages/api/agents/[id]/performance.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  const { id } = req.query;

  if (req.method === "GET") {
    const { days = "30" } = req.query;
    const since = new Date();
    since.setDate(since.getDate() - parseInt(days as string));

    const logs = await prisma.agentPerformanceDaily.findMany({
      where: { agentId: id as string, date: { gte: since } },
      orderBy: { date: "asc" },
    });
    return res.status(200).json(logs);
  }

  // POST — upsert today's performance entry (called by worker processor)
  if (req.method === "POST") {
    const {
      date, leadsDiscovered, leadsVerified, emailsSent,
      emailsOpened, emailsReplied, conversions, revenue, cost, retries, failures,
    } = req.body;

    const d = date ? new Date(date) : new Date();
    d.setHours(0, 0, 0, 0);

    const roi = cost > 0 ? (revenue - cost) / cost : 0;

    const record = await prisma.agentPerformanceDaily.upsert({
      where: { agentId_date: { agentId: id as string, date: d } },
      update: {
        leadsDiscovered: { increment: leadsDiscovered ?? 0 },
        leadsVerified:   { increment: leadsVerified ?? 0 },
        emailsSent:      { increment: emailsSent ?? 0 },
        emailsOpened:    { increment: emailsOpened ?? 0 },
        emailsReplied:   { increment: emailsReplied ?? 0 },
        conversions:     { increment: conversions ?? 0 },
        revenue:         { increment: revenue ?? 0 },
        cost:            { increment: cost ?? 0 },
        retries:         { increment: retries ?? 0 },
        failures:        { increment: failures ?? 0 },
      },
      create: {
        agentId: id as string,
        date: d,
        leadsDiscovered: leadsDiscovered ?? 0,
        leadsVerified:   leadsVerified ?? 0,
        emailsSent:      emailsSent ?? 0,
        emailsOpened:    emailsOpened ?? 0,
        emailsReplied:   emailsReplied ?? 0,
        conversions:     conversions ?? 0,
        revenue:         revenue ?? 0,
        cost:            cost ?? 0,
        roi,
        retries:         retries ?? 0,
        failures:        failures ?? 0,
      },
    });

    // Keep agent-level totals in sync
    await prisma.agentProfile.update({
      where: { id: id as string },
      data: {
        totalRevenue: { increment: revenue ?? 0 },
        totalCost:    { increment: cost ?? 0 },
      },
    });

    return res.status(200).json(record);
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "agent:read" });
