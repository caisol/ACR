// apps/web/src/pages/api/email/webhook.ts
import { NextApiRequest, NextApiResponse } from "next";
import crypto from "crypto";
import { handleSendGridWebhook, SendGridWebhookEvent } from "@/lib/email/engine";

export const config = { api: { bodyParser: false } };

async function getRawBody(req: NextApiRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk.toString()));
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const rawBody = await getRawBody(req);

  // Verify SendGrid webhook signature
  const webhookSecret = process.env.SENDGRID_WEBHOOK_SECRET;
  if (webhookSecret) {
    const signature = req.headers["x-twilio-email-event-webhook-signature"] as string;
    const timestamp = req.headers["x-twilio-email-event-webhook-timestamp"] as string;

    if (signature && timestamp) {
      const payload = timestamp + rawBody;
      const expected = crypto
        .createHmac("sha256", webhookSecret)
        .update(payload)
        .digest("base64");

      if (signature !== expected) {
        return res.status(401).json({ error: "Invalid webhook signature" });
      }
    }
  }

  let events: SendGridWebhookEvent[];
  try {
    events = JSON.parse(rawBody);
    if (!Array.isArray(events)) events = [events];
  } catch {
    return res.status(400).json({ error: "Invalid JSON payload" });
  }

  await handleSendGridWebhook(events);
  return res.status(200).json({ processed: events.length });
}
