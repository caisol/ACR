// packages/shared/src/index.ts

// ─── Pagination ───────────────────────────────────────────────────────────────
export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// ─── API Error ────────────────────────────────────────────────────────────────
export interface ApiError {
  error: string;
  code?: string;
  details?: Record<string, unknown>;
}

// ─── Lead Status Labels ───────────────────────────────────────────────────────
export const LEAD_STATUS_LABELS: Record<string, string> = {
  CANDIDATE: "Candidate",
  VERIFIED: "Verified",
  ENRICHED: "Enriched",
  SCORED: "Scored",
  OUTREACH_QUEUED: "Outreach Queued",
  OUTREACH_SENT: "Outreach Sent",
  REPLIED: "Replied",
  CONVERTED: "Converted",
  DISQUALIFIED: "Disqualified",
  SUPPRESSED: "Suppressed",
};

// ─── Agent Lifecycle Labels ───────────────────────────────────────────────────
export const AGENT_LIFECYCLE_LABELS: Record<string, string> = {
  CANDIDATE: "Candidate",
  ACTIVE: "Active",
  UPGRADE_RECOMMENDED: "Upgrade Recommended",
  DISABLE_RECOMMENDED: "Disable Recommended",
  DISABLED: "Disabled",
};

// ─── Source Labels ────────────────────────────────────────────────────────────
export const SOURCE_LABELS: Record<string, string> = {
  google_maps: "Google Maps",
  linkedin: "LinkedIn",
  facebook: "Facebook",
  tdlr: "TDLR / .gov",
};

// ─── Utility Functions ────────────────────────────────────────────────────────
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

export function formatROI(roi: number): string {
  return `${roi > 0 ? "+" : ""}${(roi * 100).toFixed(1)}%`;
}

export function formatPercent(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

export function timeAgo(date: Date | string): string {
  const diff = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export function retry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  delayMs = 1000
): Promise<T> {
  return fn().catch(async (err) => {
    if (maxRetries <= 0) throw err;
    await sleep(delayMs);
    return retry(fn, maxRetries - 1, delayMs * 2);
  });
}
