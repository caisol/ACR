// apps/web/src/pages/api/system/heal.ts
import { NextApiResponse } from "next";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { selfHealingQueue } from "@asm/queue";

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { action = "full_cycle" } = req.body;

  const job = await selfHealingQueue.add(
    action,
    { action },
    { jobId: `manual:${action}:${Date.now()}` }
  );

  return res.status(202).json({
    message: "Self-healing cycle queued",
    jobId: job.id,
    action,
  });
}

export default withAuth(handler, { requireRole: "ADMIN" });
