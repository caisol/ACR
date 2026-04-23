// apps/web/src/pages/api/email/track/open.ts
import { NextApiRequest, NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// 1x1 transparent GIF
const PIXEL = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { lid, eid } = req.query; // leadId, emailEventId

  // Track open asynchronously, don't block pixel response
  if (lid) {
    prisma.emailEvent
      .updateMany({
        where: {
          leadId: lid as string,
          status: { in: ["SENT", "DELIVERED"] },
        },
        data: { status: "OPENED", openedAt: new Date() },
      })
      .catch(() => {});

    prisma.agentActionLog
      .create({
        data: {
          leadId: lid as string,
          action: "email_opened_pixel",
          status: "SUCCESS",
          output: { leadId: lid, userAgent: req.headers["user-agent"] },
        },
      })
      .catch(() => {});
  }

  res.setHeader("Content-Type", "image/gif");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
  return res.status(200).send(PIXEL);
}
