// apps/web/src/lib/spend/tracker.ts
/**
 * Spend Tracker
 * Called any time the system incurs a cost (API calls, email sends, etc.)
 * Automatically trips SpendControl limits and blocks further spend.
 *
 * HARD RULE: No action may increase spend beyond active limits.
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export interface SpendEvent {
  policyId?: string;
  agentId?: string;
  runId?: string;
  amount: number;       // USD
  reason: string;       // e.g. "email_send", "api_call", "scrape_job"
}

export async function recordSpend(event: SpendEvent): Promise<{
  allowed: boolean;
  trippedControls: string[];
}> {
  const trippedControls: string[] = [];

  // Check existing trips first — fast-path reject
  if (event.policyId) {
    const alreadyTripped = await prisma.spendControl.findFirst({
      where: { policyId: event.policyId, isTripped: true },
    });
    if (alreadyTripped) {
      await logSpendBlocked(event, alreadyTripped.id);
      return { allowed: false, trippedControls: [alreadyTripped.id] };
    }
  }

  // Update spend amounts on all matching controls
  const controls = await prisma.spendControl.findMany({
    where: {
      isTripped: false,
      OR: [
        ...(event.policyId ? [{ policyId: event.policyId }] : []),
        ...(event.agentId  ? [{ agentId: event.agentId }]   : []),
        { policyId: null, agentId: null }, // global controls
      ],
    },
  });

  for (const control of controls) {
    const newSpent = Number(control.spentAmount) + event.amount;

    if (newSpent >= Number(control.limitAmount)) {
      // Trip the control
      await prisma.spendControl.update({
        where: { id: control.id },
        data: {
          spentAmount: newSpent,
          isTripped: true,
          trippedAt: new Date(),
        },
      });

      await prisma.agentActionLog.create({
        data: {
          runId: event.runId,
          agentId: event.agentId,
          action: "spend_control_tripped",
          status: "SUCCESS",
          output: {
            controlId: control.id,
            type: control.type,
            limit: control.limitAmount,
            spent: newSpent,
            triggerEvent: event.reason,
          },
        },
      });

      trippedControls.push(control.id);
    } else {
      await prisma.spendControl.update({
        where: { id: control.id },
        data: { spentAmount: { increment: event.amount } },
      });
    }
  }

  // Update run total cost
  if (event.runId) {
    await prisma.run.update({
      where: { id: event.runId },
      data: { totalCost: { increment: event.amount } },
    });
  }

  // Update agent total cost
  if (event.agentId) {
    await prisma.agentProfile.update({
      where: { id: event.agentId },
      data: { totalCost: { increment: event.amount } },
    });
  }

  return {
    allowed: trippedControls.length === 0,
    trippedControls,
  };
}

export async function recordRevenue(opts: {
  policyId?: string;
  agentId?: string;
  runId?: string;
  leadId?: string;
  amount: number;
  reason: string;
}): Promise<void> {
  if (opts.runId) {
    await prisma.run.update({
      where: { id: opts.runId },
      data: { totalRevenue: { increment: opts.amount } },
    });
  }

  if (opts.agentId) {
    await prisma.agentProfile.update({
      where: { id: opts.agentId },
      data: { totalRevenue: { increment: opts.amount } },
    });
  }

  await prisma.agentActionLog.create({
    data: {
      leadId: opts.leadId,
      runId: opts.runId,
      agentId: opts.agentId,
      action: "revenue_recorded",
      status: "SUCCESS",
      output: { amount: opts.amount, reason: opts.reason },
    },
  });
}

async function logSpendBlocked(event: SpendEvent, controlId: string) {
  await prisma.agentActionLog.create({
    data: {
      runId: event.runId,
      agentId: event.agentId,
      action: "spend_blocked",
      status: "SKIPPED",
      output: {
        reason: "spend_control_already_tripped",
        controlId,
        blockedAmount: event.amount,
        blockedReason: event.reason,
      },
    },
  });
}
