// apps/web/src/pages/api/runs/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { dispatchDiscoveryJob } from "@asm/queue";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {

  // GET /api/runs
  if (req.method === "GET") {
    const { policyId, agentId, status, page = "1", limit = "20" } = req.query;

    const where: Record<string, unknown> = {};
    if (policyId) where.policyId = policyId;
    if (agentId) where.agentId = agentId;
    if (status) where.status = status;

    const [runs, total] = await Promise.all([
      prisma.run.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (parseInt(page as string) - 1) * parseInt(limit as string),
        take: parseInt(limit as string),
      }),
      prisma.run.count({ where }),
    ]);

    return res.status(200).json({ data: runs, pagination: { page: parseInt(page as string), limit: parseInt(limit as string), total } });
  }

  // POST /api/runs
  if (req.method === "POST") {
    try {
      const { policyId, agentId } = req.body;

      if (!policyId) {
        return res.status(400).json({ error: "policyId is required" });
      }

      const policy = await prisma.adminPolicy.findUnique({
        where: { id: policyId },
      });

      if (!policy) {
        return res.status(404).json({ error: "Policy not found" });
      }

      if (policy.status !== "ACTIVE") {
        return res.status(400).json({ error: "Policy is not ACTIVE" });
      }

      // CREATE RUN
      const run = await prisma.run.create({
        data: {
          policyId,
          agentId: agentId ?? null,
          status: "PENDING",
          triggeredBy: "manual",
        },
      });

      console.log("[Runs] Run created:", run.id);

      await dispatchDiscoveryJob({
        runId: run.id,
        policyId: policy.id,
        agentId: agentId ?? "default",
        source: policy.source,
        vertical: policy.vertical,
        dorkTemplate: policy.dorkTemplate,
        maxLeads: policy.maxLeadsPerRun,
      });

      console.log("[Runs] Discovery job enqueued");

      // UPDATE RUN STATUS
      await prisma.run.update({
        where: { id: run.id },
        data: {
          status: "RUNNING",
          startedAt: new Date(),
        },
      });

      // LOG ACTION (SAFE)
      await prisma.agentActionLog.create({
        data: {
          userId: req.user?.id || "dev-user",
          runId: run.id,
          action: "run_triggered",
          status: "SUCCESS",
          input: { policyId, agentId },
        },
      });

      return res.status(201).json(run);

    } catch (err) {
      console.error("[Runs] Run error:", err);
      return res.status(500).json({ error: "Run execution failed" });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler);