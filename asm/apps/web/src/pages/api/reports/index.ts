// apps/web/src/pages/api/reports/index.ts
import { NextApiResponse } from "next";
import { PrismaClient } from "@prisma/client";
import { withAuth, AuthenticatedRequest } from "@/lib/auth/rbac";
import { dispatchReportJob } from "@asm/queue";

const prisma = new PrismaClient();

async function handler(req: AuthenticatedRequest, res: NextApiResponse) {
  // GET — list past reports
  if (req.method === "GET") {
    const { type, status, page = "1", limit = "20" } = req.query;
    const where: Record<string, unknown> = {};
    if (type) where.type = type;
    if (status) where.status = status;

    const [reports, total] = await Promise.all([
      prisma.reportJob.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (parseInt(page as string) - 1) * parseInt(limit as string),
        take: parseInt(limit as string),
        select: {
          id: true, type: true, status: true, startDate: true, endDate: true,
          timezone: true, generatedAt: true, createdAt: true,
          requestedByUser: { select: { name: true, email: true } },
        },
      }),
      prisma.reportJob.count({ where }),
    ]);

    return res.status(200).json({ data: reports, pagination: { page, limit, total } });
  }

  // POST — request a new report
  if (req.method === "POST") {
    const {
      type = "same_day",
      startDate,
      endDate,
      timezone = "America/Chicago",
      agentId,
      verticals,
      sources,
    } = req.body;

    const VALID_REPORT_TYPES = ["same_day", "hourly", "custom_range", "weekly", "monthly"];
    if (!VALID_REPORT_TYPES.includes(type)) {
      return res.status(400).json({ error: `Invalid report type. Must be one of: ${VALID_REPORT_TYPES.join(", ")}` });
    }

    // Resolve date range
    let resolvedStart: string;
    let resolvedEnd: string;

    const now = new Date();

    if (type === "same_day") {
      const { toZonedTime, fromZonedTime } = await import("date-fns-tz");
      const todayInTz = toZonedTime(now, timezone);
      const startOfDay = new Date(todayInTz);
      startOfDay.setHours(0, 0, 0, 0);
      resolvedStart = fromZonedTime(startOfDay, timezone).toISOString();
      resolvedEnd = now.toISOString();
    } else if (type === "hourly") {
      resolvedStart = new Date(now.getTime() - 3600000).toISOString();
      resolvedEnd = now.toISOString();
    } else {
      if (!startDate || !endDate) {
        return res.status(400).json({ error: "startDate and endDate are required for custom_range" });
      }
      resolvedStart = startDate;
      resolvedEnd = endDate;
    }

    const reportJob = await prisma.reportJob.create({
      data: {
        requestedBy: req.user!.id,
        type: type.toUpperCase(),
        status: "PENDING",
        startDate: new Date(resolvedStart),
        endDate: new Date(resolvedEnd),
        timezone,
        agentId,
        verticals: verticals ?? [],
        sources: sources ?? [],
      },
    });

    await dispatchReportJob({
      reportJobId: reportJob.id,
      type,
      startDate: resolvedStart,
      endDate: resolvedEnd,
      timezone,
      agentId,
      verticals,
      sources,
    });

    return res.status(201).json({
      id: reportJob.id,
      status: "PENDING",
      message: "Report queued. Fetch result at GET /api/reports/:id",
    });
  }

  return res.status(405).json({ error: "Method not allowed" });
}

export default withAuth(handler, { permission: "report:read" });
