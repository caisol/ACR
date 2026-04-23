// apps/web/src/pages/api/health.ts
import { NextApiRequest, NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { getQueueStats } from "@asm/queue";

const prisma = new PrismaClient();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const checks: Record<string, { status: string; latencyMs?: number; error?: string }> = {};

  // DB check
  const t0 = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = { status: "ok", latencyMs: Date.now() - t0 };
  } catch (e) {
    checks.database = { status: "error", error: (e as Error).message };
  }

  // Queue check
  const t1 = Date.now();
  try {
    const stats = await getQueueStats();
    checks.queues = { status: "ok", latencyMs: Date.now() - t1 };
    return res.status(200).json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      checks,
      queues: stats,
    });
  } catch (e) {
    checks.queues = { status: "error", error: (e as Error).message };
  }

  const allOk = Object.values(checks).every(c => c.status === "ok");
  return res.status(allOk ? 200 : 503).json({
    status: allOk ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
    checks,
  });
}
