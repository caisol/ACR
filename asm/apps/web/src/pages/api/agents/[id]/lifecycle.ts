// apps/web/src/pages/api/agents/[id]/lifecycle.ts
import { NextApiResponse } from "next";
import { PrismaClient, AgentLifecycle } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";

const prisma = new PrismaClient();

const VALID_TRANSITIONS: Record<AgentLifecycle, AgentLifecycle[]> = {
  CANDIDATE:            ["ACTIVE", "DISABLED"],
  ACTIVE:               ["UPGRADE_RECOMMENDED", "DISABLE_RECOMMENDED", "DISABLED"],
  UPGRADE_RECOMMENDED:  ["ACTIVE", "DISABLED"],
  DISABLE_RECOMMENDED:  ["ACTIVE", "DISABLED"],
  DISABLED:             [], // Disabled = terminal. System rule: never delete.
};

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { id } = req.query;
  const { lifecycle, reason } = req.body as { lifecycle: AgentLifecycle; reason?: string };

  if (!lifecycle) return res.status(400).json({ error: "lifecycle is required" });

  const agent = await prisma.agentProfile.findUnique({ where: { id: id as string } });
  if (!agent) return res.status(404).json({ error: "Agent not found" });

  const validNext = VALID_TRANSITIONS[agent.lifecycle] ?? [];
  if (!validNext.includes(lifecycle)) {
    return res.status(400).json({
      error: `Invalid transition: ${agent.lifecycle} → ${lifecycle}`,
      validTransitions: validNext,
    });
  }

  // HARD RULE: DISABLED agents cannot be deleted, only disabled.
  if (lifecycle === "DISABLED" && !reason) {
    return res.status(400).json({ error: "reason is required when disabling an agent" });
  }

  const updated = await prisma.agentProfile.update({
    where: { id: id as string },
    data: {
      lifecycle,
      isActive: lifecycle !== "DISABLED",
      ...(lifecycle === "DISABLED" && { disableReason: reason }),
      ...(lifecycle === "UPGRADE_RECOMMENDED" && { upgradeReason: reason }),
      lastRecommendAt: new Date(),
    },
  });

  await prisma.agentActionLog.create({
    data: {
      agentId: id as string,
      userId: req.user!.id,
      action: `agent_lifecycle_${lifecycle.toLowerCase()}`,
      status: "SUCCESS",
      output: {
        from: agent.lifecycle,
        to: lifecycle,
        reason,
        triggeredBy: req.user!.email,
      },
    },
  });

  return res.status(200).json(updated);
}

export default withAuth(handler, { permission: "agent:write" });
