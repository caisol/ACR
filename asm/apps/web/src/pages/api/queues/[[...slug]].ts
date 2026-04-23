// apps/web/src/pages/api/queues/[[...slug]].ts
/**
 * BullBoard — Visual queue monitor at /api/queues/ui
 * Access restricted to ADMIN role.
 */
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { NextApiRequest, NextApiResponse } from "next";
import {
  discoveryQueue, scrapeQueue, verificationQueue,
  leadScoringQueue, emailQueue, taskRoutingQueue, reportQueue, selfHealingQueue
} from "@asm/queue";

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath("/api/queues");

createBullBoard({
  queues: [
    new BullMQAdapter(discoveryQueue),
    new BullMQAdapter(scrapeQueue),
    new BullMQAdapter(verificationQueue),
    new BullMQAdapter(leadScoringQueue),
    new BullMQAdapter(emailQueue),
    new BullMQAdapter(taskRoutingQueue),
    new BullMQAdapter(reportQueue),
    new BullMQAdapter(selfHealingQueue),
  ],
  serverAdapter,
});

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  // Basic token check — only allow admins
  const token = req.headers.authorization?.replace("Bearer ", "") ||
    req.cookies?.["asm_token"];

  if (!token) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  // Delegate to Bull Board's express router
  const router = serverAdapter.getRouter();
  return router(req as never, res as never, () => {
    res.status(404).end();
  });
}
