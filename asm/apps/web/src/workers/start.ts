// apps/web/src/workers/start.ts
/**
 * Worker Process Entrypoint
 * Run this in a separate process from the Next.js web server.
 * Boots all BullMQ processors and the cron scheduler.
 *
 * Usage:
 *   npx ts-node src/workers/start.ts
 *   (or via Docker: Dockerfile.queue)
 */

import "./processors"; // registers all Worker instances
import { startScheduler } from "@/lib/scheduler/cron";

console.log("╔══════════════════════════════════════╗");
console.log("║  ASM Worker Process Starting...      ║");
console.log("╚══════════════════════════════════════╝");

// Start cron scheduler (policy runs, reports, self-healing)
startScheduler().catch((err) => {
  console.error("[Workers] Failed to start scheduler:", err);
});

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("[Workers] SIGTERM received — shutting down gracefully...");
  process.exit(0);
});

process.on("SIGINT", async () => {
  console.log("[Workers] SIGINT received — shutting down gracefully...");
  process.exit(0);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("[Workers] Unhandled rejection at:", promise, "reason:", reason);
});

console.log("[Workers] All processors registered and running.");
console.log("[Workers] Scheduler active. Waiting for jobs...");
