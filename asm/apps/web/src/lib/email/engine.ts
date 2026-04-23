// apps/web/src/lib/email/engine.ts
import { PrismaClient } from "@prisma/client";
import { dispatchEmailJob } from "@asm/queue";

const prisma = new PrismaClient();

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY!;
const FROM_EMAIL = process.env.FROM_EMAIL!;
const FROM_NAME = process.env.FROM_NAME || "Sales Team";
const BASE_URL = process.env.NEXT_PUBLIC_URL!;

// ─── Send Email ───────────────────────────────────────────────────────────────

export interface SendEmailOptions {
  leadId: string;
  runId?: string;
  agentId?: string;
  toEmail: string;
  subject: string;
  bodyHtml: string;
  bodyText?: string;
  templateId?: string;
  trackingParams?: Record<string, string>;
}

export async function sendEmail(opts: SendEmailOptions): Promise<{ success: boolean; messageId?: string; error?: string }> {
  // Create email event record first (queued)
  const emailEvent = await prisma.emailEvent.create({
    data: {
      leadId: opts.leadId,
      runId: opts.runId,
      templateId: opts.templateId,
      fromEmail: FROM_EMAIL,
      toEmail: opts.toEmail,
      subject: opts.subject,
      bodyHtml: injectTracking(opts.bodyHtml, opts.leadId),
      bodyText: opts.bodyText,
      status: "QUEUED",
    },
  });

  await prisma.agentActionLog.create({
    data: {
      leadId: opts.leadId,
      runId: opts.runId,
      agentId: opts.agentId,
      action: "email_queued",
      status: "SUCCESS",
      output: { emailEventId: emailEvent.id, toEmail: opts.toEmail },
    },
  });

  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${SENDGRID_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{
          to: [{ email: opts.toEmail }],
          custom_args: {
            lead_id: opts.leadId,
            email_event_id: emailEvent.id,
            run_id: opts.runId ?? "",
          },
        }],
        from: { email: FROM_EMAIL, name: FROM_NAME },
        subject: opts.subject,
        content: [
          { type: "text/html", value: emailEvent.bodyHtml },
          ...(opts.bodyText ? [{ type: "text/plain", value: opts.bodyText }] : []),
        ],
        tracking_settings: {
          click_tracking: { enable: true },
          open_tracking: { enable: true },
        },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`SendGrid error: ${response.status} — ${error}`);
    }

    const messageId = response.headers.get("x-message-id") ?? undefined;

    await prisma.emailEvent.update({
      where: { id: emailEvent.id },
      data: { status: "SENT", providerMsgId: messageId },
    });

    await prisma.agentActionLog.create({
      data: {
        leadId: opts.leadId,
        runId: opts.runId,
        agentId: opts.agentId,
        action: "email_sent",
        status: "SUCCESS",
        output: { emailEventId: emailEvent.id, messageId },
      },
    });

    // Update run counter
    if (opts.runId) {
      await prisma.run.update({
        where: { id: opts.runId },
        data: { emailsSent: { increment: 1 } },
      });
    }

    // Update lead status
    await prisma.lead.update({
      where: { id: opts.leadId },
      data: { status: "OUTREACH_SENT" },
    });

    // Update template stats
    if (opts.templateId) {
      await prisma.emailTemplate.update({
        where: { id: opts.templateId },
        data: { sendCount: { increment: 1 } },
      });
    }

    return { success: true, messageId };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown error";

    await prisma.emailEvent.update({
      where: { id: emailEvent.id },
      data: { status: "FAILED", failedAt: new Date(), failReason: errorMsg },
    });

    await prisma.agentActionLog.create({
      data: {
        leadId: opts.leadId,
        runId: opts.runId,
        agentId: opts.agentId,
        action: "email_failed",
        status: "FAILURE",
        errorMsg,
        output: { emailEventId: emailEvent.id },
      },
    });

    return { success: false, error: errorMsg };
  }
}

// ─── Tracking Pixel + Link Injection ──────────────────────────────────────────

function injectTracking(html: string, leadId: string): string {
  const pixel = `<img src="${BASE_URL}/api/email/track/open?lid=${leadId}" width="1" height="1" style="display:none" />`;

  // Inject pixel before </body>
  if (html.includes("</body>")) {
    return html.replace("</body>", `${pixel}</body>`);
  }
  return html + pixel;
}

// ─── Email Webhook Handler (SendGrid) ────────────────────────────────────────

export interface SendGridWebhookEvent {
  email: string;
  timestamp: number;
  event: "delivered" | "open" | "click" | "bounce" | "spamreport" | "unsubscribe";
  sg_message_id?: string;
  lead_id?: string;
  email_event_id?: string;
  url?: string;
}

// Email status ordering — higher index = more advanced state
const EMAIL_STATUS_ORDER: Record<string, number> = {
  QUEUED: 0,
  SENT: 1,
  DELIVERED: 2,
  OPENED: 3,
  CLICKED: 4,
  REPLIED: 5,
  BOUNCED: 6,
  FAILED: 6,
};

export async function handleSendGridWebhook(events: SendGridWebhookEvent[]) {
  for (const event of events) {
    const emailEventId = event.email_event_id;
    const leadId = event.lead_id;

    if (!emailEventId || !leadId) continue;

    const now = new Date();
    let newStatus = "";
    let statusUpdate: Record<string, unknown> = {};
    let actionName = "";

    switch (event.event) {
      case "delivered":
        newStatus = "DELIVERED";
        statusUpdate = { deliveredAt: now };
        actionName = "email_delivered";
        break;
      case "open":
        newStatus = "OPENED";
        statusUpdate = { openedAt: now };
        actionName = "email_opened";
        break;
      case "click":
        newStatus = "CLICKED";
        statusUpdate = { clickedAt: now };
        actionName = "email_clicked";
        break;
      case "bounce":
        newStatus = "BOUNCED";
        statusUpdate = { failedAt: now, failReason: "bounce" };
        actionName = "email_bounced";
        break;
      default:
        continue;
    }

    // Prevent status from going backwards (e.g. DELIVERED arriving after CLICKED)
    const existing = await prisma.emailEvent.findUnique({
      where: { id: emailEventId },
      select: { status: true },
    });

    if (existing && EMAIL_STATUS_ORDER[newStatus] !== undefined && EMAIL_STATUS_ORDER[existing.status] !== undefined) {
      if (EMAIL_STATUS_ORDER[newStatus] > EMAIL_STATUS_ORDER[existing.status]) {
        statusUpdate.status = newStatus;
      }
      // else: keep current status, but still record timestamps
    } else {
      statusUpdate.status = newStatus;
    }

    await prisma.emailEvent.update({
      where: { id: emailEventId },
      data: statusUpdate,
    });

    await prisma.agentActionLog.create({
      data: {
        leadId,
        action: actionName,
        status: "SUCCESS",
        output: { emailEventId, event: event.event, url: event.url },
        createdAt: new Date(event.timestamp * 1000),
      },
    });

    // Update template rates if we have template context
    if (event.event === "open" || event.event === "click") {
      const emailEvt = await prisma.emailEvent.findUnique({
        where: { id: emailEventId },
        select: { templateId: true },
      });
      if (emailEvt?.templateId) {
        await recalcTemplateRates(emailEvt.templateId);
      }
    }
  }
}

async function recalcTemplateRates(templateId: string) {
  const [total, opened, clicked, replied] = await Promise.all([
    prisma.emailEvent.count({ where: { templateId, status: { notIn: ["QUEUED", "FAILED"] } } }),
    prisma.emailEvent.count({ where: { templateId, status: { in: ["OPENED", "CLICKED", "REPLIED"] } } }),
    prisma.emailEvent.count({ where: { templateId, status: { in: ["CLICKED", "REPLIED"] } } }),
    prisma.emailEvent.count({ where: { templateId, status: "REPLIED" } }),
  ]);

  if (total === 0) return;

  await prisma.emailTemplate.update({
    where: { id: templateId },
    data: {
      openRate: opened / total,
      clickRate: clicked / total,
      replyRate: replied / total,
    },
  });
}

// ─── Smart Template Selector ──────────────────────────────────────────────────

export async function selectBestTemplate(vertical: string, score: number) {
  return prisma.emailTemplate.findFirst({
    where: {
      isActive: true,
      isQuarantine: false,
      minScore: { lte: score },
      OR: [{ vertical }, { vertical: null }],
    },
    orderBy: [{ replyRate: "desc" }, { openRate: "desc" }],
  });
}
