// apps/web/src/pages/dashboard.tsx
// Production ASM Dashboard — Command Center
// Aesthetic: Military-grade dark ops. Monospace terminals. Green-on-black data feeds.

import { useState, useEffect, useCallback } from "react";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell, RadarChart,
  Radar, PolarGrid, PolarAngleAxis, LineChart, Line
} from "recharts";

// ─── Types ────────────────────────────────────────────────────────────────────

interface DashboardStats {
  leadsToday: number;
  leadsVerified: number;
  emailsSent: number;
  emailsOpened: number;
  emailsReplied: number;
  conversions: number;
  revenue: number;
  cost: number;
  roi: number;
  activeAgents: number;
  queueDepth: number;
  failureRate: number;
}

interface Lead {
  id: string;
  companyName: string;
  vertical: string;
  source: string;
  scoreTotal: number;
  status: string;
  city: string;
  state: string;
  createdAt: string;
}

interface Agent {
  id: string;
  name: string;
  lifecycle: string;
  totalRevenue: number;
  totalCost: number;
  roi: number;
}

interface QueueStat {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
}

// ─── Mock data (replace with real API calls) ──────────────────────────────────

const MOCK_STATS: DashboardStats = {
  leadsToday: 247, leadsVerified: 189, emailsSent: 143, emailsOpened: 61,
  emailsReplied: 14, conversions: 3, revenue: 8400, cost: 1240, roi: 5.77,
  activeAgents: 4, queueDepth: 38, failureRate: 2.1,
};

const MOCK_HOURLY = Array.from({ length: 14 }, (_, i) => ({
  hour: `${(7 + i).toString().padStart(2, "0")}:00`,
  leads: Math.floor(Math.random() * 30 + 5),
  emails: Math.floor(Math.random() * 20 + 2),
  failures: Math.floor(Math.random() * 3),
}));

const MOCK_SOURCES = [
  { source: "google_maps", leads: 112, cost: 420, revenue: 3200 },
  { source: "linkedin", leads: 67, cost: 380, revenue: 2800 },
  { source: "tdlr", leads: 44, cost: 180, revenue: 1400 },
  { source: "facebook", leads: 24, cost: 260, revenue: 1000 },
];

const MOCK_LEADS: Lead[] = [
  { id: "1", companyName: "Garcia's Mexican Grill", vertical: "restaurants", source: "google_maps", scoreTotal: 87, status: "OUTREACH_SENT", city: "Dallas", state: "TX", createdAt: "2026-04-21T09:14:00Z" },
  { id: "2", companyName: "Patel & Associates Law", vertical: "law_firms", source: "linkedin", scoreTotal: 91, status: "REPLIED", city: "Houston", state: "TX", createdAt: "2026-04-21T08:45:00Z" },
  { id: "3", companyName: "Lone Star HVAC LLC", vertical: "hvac", source: "tdlr", scoreTotal: 78, status: "SCORED", city: "Austin", state: "TX", createdAt: "2026-04-21T08:12:00Z" },
  { id: "4", companyName: "Morrison Dental Group", vertical: "medical", source: "google_maps", scoreTotal: 83, status: "VERIFIED", city: "San Antonio", state: "TX", createdAt: "2026-04-21T07:58:00Z" },
  { id: "5", companyName: "Nguyen Real Estate", vertical: "real_estate", source: "facebook", scoreTotal: 72, status: "CANDIDATE", city: "Plano", state: "TX", createdAt: "2026-04-21T07:33:00Z" },
  { id: "6", companyName: "Capital City Roofing", vertical: "construction", source: "tdlr", scoreTotal: 69, status: "OUTREACH_QUEUED", city: "Austin", state: "TX", createdAt: "2026-04-21T07:11:00Z" },
];

const MOCK_AGENTS: Agent[] = [
  { id: "a1", name: "Agent Alpha", lifecycle: "ACTIVE", totalRevenue: 4200, totalCost: 580, roi: 6.24 },
  { id: "a2", name: "Agent Beta", lifecycle: "ACTIVE", totalRevenue: 2800, totalCost: 420, roi: 5.67 },
  { id: "a3", name: "Agent Gamma", lifecycle: "UPGRADE_RECOMMENDED", totalRevenue: 1400, totalCost: 180, roi: 6.78 },
  { id: "a4", name: "Agent Delta", lifecycle: "DISABLE_RECOMMENDED", totalRevenue: 0, totalCost: 60, roi: -1.0 },
];

const MOCK_QUEUES: QueueStat[] = [
  { name: "discovery_jobs", waiting: 12, active: 3, completed: 847, failed: 4 },
  { name: "worker_scrape_jobs", waiting: 18, active: 5, completed: 1203, failed: 12 },
  { name: "verification_jobs", waiting: 6, active: 2, completed: 734, failed: 3 },
  { name: "lead_scoring_jobs", waiting: 2, active: 1, completed: 721, failed: 1 },
  { name: "email_jobs", waiting: 0, active: 0, completed: 143, failed: 2 },
];

const MOCK_RADAR = [
  { dim: "Sellability", value: 74 },
  { dim: "Urgency", value: 68 },
  { dim: "Pain", value: 81 },
  { dim: "Contactability", value: 59 },
  { dim: "TimeToCash", value: 72 },
];

// ─── Utilities ────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  CANDIDATE: "#4b5563",
  VERIFIED: "#1d4ed8",
  ENRICHED: "#7c3aed",
  SCORED: "#0e7490",
  OUTREACH_QUEUED: "#b45309",
  OUTREACH_SENT: "#15803d",
  REPLIED: "#16a34a",
  CONVERTED: "#22c55e",
  DISQUALIFIED: "#991b1b",
  SUPPRESSED: "#374151",
};

const LIFECYCLE_COLORS: Record<string, string> = {
  CANDIDATE: "#6b7280",
  ACTIVE: "#22c55e",
  UPGRADE_RECOMMENDED: "#f59e0b",
  DISABLE_RECOMMENDED: "#ef4444",
  DISABLED: "#374151",
};

function fmt(n: number): string {
  if (n >= 1000000) return `$${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}K`;
  return `$${n}`;
}

function pct(n: number): string {
  return `${n > 0 ? "+" : ""}${(n * 100).toFixed(1)}%`;
}

function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}

// ─── Components ───────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, accent = false, warn = false }: {
  label: string; value: string | number; sub?: string; accent?: boolean; warn?: boolean;
}) {
  return (
    <div style={{
      background: "rgba(0,0,0,0.6)",
      border: `1px solid ${warn ? "#7f1d1d" : accent ? "#14532d" : "#1f2937"}`,
      borderRadius: 2,
      padding: "16px 20px",
      fontFamily: "'IBM Plex Mono', monospace",
    }}>
      <div style={{ fontSize: 10, color: "#6b7280", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 6 }}>
        {label}
      </div>
      <div style={{ fontSize: 26, fontWeight: 700, color: warn ? "#ef4444" : accent ? "#22c55e" : "#e5e7eb", lineHeight: 1 }}>
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: 11, color: "#4b5563", marginTop: 4 }}>{sub}</div>
      )}
    </div>
  );
}

function SectionHeader({ title, badge }: { title: string; badge?: string | number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
      <div style={{
        width: 3, height: 14, background: "#22c55e",
        boxShadow: "0 0 6px #22c55e",
      }} />
      <span style={{
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", color: "#9ca3af",
      }}>{title}</span>
      {badge !== undefined && (
        <span style={{
          background: "#111827", border: "1px solid #374151",
          borderRadius: 2, padding: "1px 7px", fontSize: 11,
          color: "#6b7280", fontFamily: "'IBM Plex Mono', monospace",
        }}>{badge}</span>
      )}
    </div>
  );
}

function LeadRow({ lead }: { lead: Lead }) {
  const color = STATUS_COLORS[lead.status] ?? "#6b7280";
  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "1fr 90px 90px 60px 90px 80px",
      gap: 8, padding: "8px 12px",
      borderBottom: "1px solid #111827",
      fontFamily: "'IBM Plex Mono', monospace",
      fontSize: 12,
      alignItems: "center",
      transition: "background 0.1s",
    }}
      onMouseEnter={e => (e.currentTarget.style.background = "#0d1117")}
      onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
    >
      <div style={{ color: "#d1d5db", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {lead.companyName}
        <span style={{ color: "#4b5563", marginLeft: 8 }}>{lead.vertical}</span>
      </div>
      <div style={{ color: "#6b7280" }}>{lead.city}, {lead.state}</div>
      <div style={{ color: "#6b7280" }}>{lead.source.replace("_", " ")}</div>
      <div style={{
        color: lead.scoreTotal >= 80 ? "#22c55e" : lead.scoreTotal >= 60 ? "#f59e0b" : "#ef4444",
        fontWeight: 700,
      }}>{lead.scoreTotal}</div>
      <div>
        <span style={{
          background: color + "22", border: `1px solid ${color}44`,
          color: color, borderRadius: 2, padding: "1px 6px", fontSize: 10, letterSpacing: "0.08em",
        }}>{lead.status.replace(/_/g, " ")}</span>
      </div>
      <div style={{ color: "#4b5563" }}>{timeAgo(lead.createdAt)}</div>
    </div>
  );
}

function AgentCard({ agent }: { agent: Agent }) {
  const lc = agent.lifecycle;
  const color = LIFECYCLE_COLORS[lc] ?? "#6b7280";
  const roiPositive = agent.roi > 0;

  return (
    <div style={{
      background: "rgba(0,0,0,0.5)",
      border: `1px solid ${lc === "DISABLE_RECOMMENDED" ? "#7f1d1d" : lc === "UPGRADE_RECOMMENDED" ? "#78350f" : "#1f2937"}`,
      borderRadius: 2, padding: "14px 16px",
      fontFamily: "'IBM Plex Mono', monospace",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ color: "#e5e7eb", fontSize: 13, fontWeight: 600 }}>{agent.name}</span>
        <span style={{
          color, fontSize: 9, letterSpacing: "0.15em", textTransform: "uppercase",
          border: `1px solid ${color}44`, padding: "2px 6px", borderRadius: 2,
        }}>{lc.replace(/_/g, " ")}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div>
          <div style={{ fontSize: 9, color: "#4b5563", marginBottom: 2 }}>REVENUE</div>
          <div style={{ fontSize: 16, color: "#22c55e", fontWeight: 700 }}>{fmt(agent.totalRevenue)}</div>
        </div>
        <div>
          <div style={{ fontSize: 9, color: "#4b5563", marginBottom: 2 }}>COST</div>
          <div style={{ fontSize: 16, color: "#9ca3af" }}>{fmt(agent.totalCost)}</div>
        </div>
        <div>
          <div style={{ fontSize: 9, color: "#4b5563", marginBottom: 2 }}>ROI</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: roiPositive ? "#22c55e" : "#ef4444" }}>
            {pct(agent.roi)}
          </div>
        </div>
      </div>
      {(lc === "UPGRADE_RECOMMENDED" || lc === "DISABLE_RECOMMENDED") && (
        <div style={{
          marginTop: 10,
          padding: "6px 10px",
          background: lc === "DISABLE_RECOMMENDED" ? "#7f1d1d22" : "#78350f22",
          border: `1px solid ${lc === "DISABLE_RECOMMENDED" ? "#991b1b" : "#92400e"}`,
          borderRadius: 2, fontSize: 10, color: lc === "DISABLE_RECOMMENDED" ? "#fca5a5" : "#fcd34d",
        }}>
          ⚠ {lc === "DISABLE_RECOMMENDED" ? "System recommends DISABLE" : "System recommends UPGRADE"}
        </div>
      )}
    </div>
  );
}

function QueueBar({ stat }: { stat: QueueStat }) {
  const total = stat.waiting + stat.active + stat.completed + stat.failed;
  const failRate = total > 0 ? ((stat.failed / total) * 100).toFixed(1) : "0";

  return (
    <div style={{
      padding: "8px 12px",
      borderBottom: "1px solid #0d1117",
      fontFamily: "'IBM Plex Mono', monospace",
      fontSize: 11,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ color: "#9ca3af" }}>{stat.name}</span>
        <span style={{ color: "#4b5563" }}>{failRate}% fail</span>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        {[
          { label: "WAIT", val: stat.waiting, color: "#374151" },
          { label: "ACT", val: stat.active, color: "#1d4ed8" },
          { label: "DONE", val: stat.completed, color: "#166534" },
          { label: "FAIL", val: stat.failed, color: stat.failed > 10 ? "#991b1b" : "#374151" },
        ].map(({ label, val, color }) => (
          <div key={label} style={{
            background: color, color: "#9ca3af", padding: "2px 8px",
            borderRadius: 2, fontSize: 10, display: "flex", gap: 4, alignItems: "center",
          }}>
            <span style={{ color: "#6b7280" }}>{label}</span>
            <span style={{ color: "#e5e7eb", fontWeight: 600 }}>{val}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export default function Dashboard() {
  const [stats] = useState<DashboardStats>(MOCK_STATS);
  const [leads] = useState<Lead[]>(MOCK_LEADS);
  const [agents] = useState<Agent[]>(MOCK_AGENTS);
  const [queues] = useState<QueueStat[]>(MOCK_QUEUES);
  const [time, setTime] = useState(new Date());
  const [activeTab, setActiveTab] = useState<"overview" | "agents" | "queues" | "leads">("overview");

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const CHART_STYLE = {
    fontFamily: "'IBM Plex Mono', monospace",
    fontSize: 10,
    fill: "#4b5563",
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: "#030712",
      color: "#e5e7eb",
      fontFamily: "'IBM Plex Mono', monospace",
    }}>
      {/* Scanline overlay */}
      <div style={{
        position: "fixed", inset: 0, pointerEvents: "none", zIndex: 999,
        backgroundImage: "repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.03) 2px, rgba(0,0,0,0.03) 4px)",
      }} />

      {/* Top Bar */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "0 24px", height: 48,
        background: "#000", borderBottom: "1px solid #111827",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{
            fontSize: 11, letterSpacing: "0.25em", textTransform: "uppercase",
            color: "#22c55e", fontWeight: 700,
            textShadow: "0 0 8px rgba(34,197,94,0.5)",
          }}>
            ◈ ASM // AUTONOMOUS SALES MACHINE
          </div>
          <div style={{ width: 1, height: 20, background: "#1f2937" }} />
          <div style={{ fontSize: 10, color: "#4b5563", letterSpacing: "0.1em" }}>
            REVENUE ENGINE v1.0
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{
            fontSize: 10, color: "#22c55e",
            animation: "pulse 2s infinite",
          }}>
            ● SYSTEM NOMINAL
          </div>
          <div style={{ fontSize: 10, color: "#4b5563" }}>
            {time.toLocaleTimeString("en-US", { hour12: false })} CDT
          </div>
          <div style={{
            background: "#0d1117", border: "1px solid #1f2937",
            padding: "4px 12px", borderRadius: 2, fontSize: 10, color: "#6b7280",
          }}>
            ADMIN
          </div>
        </div>
      </div>

      {/* Tab Bar */}
      <div style={{
        display: "flex", gap: 0,
        borderBottom: "1px solid #111827",
        background: "#000",
        padding: "0 24px",
      }}>
        {(["overview", "agents", "queues", "leads"] as const).map((tab) => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{
            background: "none", border: "none", cursor: "pointer",
            padding: "10px 20px",
            fontSize: 10, letterSpacing: "0.15em", textTransform: "uppercase",
            color: activeTab === tab ? "#22c55e" : "#4b5563",
            borderBottom: activeTab === tab ? "2px solid #22c55e" : "2px solid transparent",
            fontFamily: "'IBM Plex Mono', monospace",
            transition: "color 0.15s",
          }}>
            {tab}
          </button>
        ))}
      </div>

      <div style={{ padding: "20px 24px" }}>

        {/* ─── OVERVIEW TAB ─── */}
        {activeTab === "overview" && (
          <>
            {/* KPI Grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8, marginBottom: 20 }}>
              <StatCard label="Leads Today" value={stats.leadsToday} sub={`${stats.leadsVerified} verified`} />
              <StatCard label="Emails Sent" value={stats.emailsSent} sub={`${stats.emailsOpened} opened`} />
              <StatCard label="Replies" value={stats.emailsReplied} sub={`${((stats.emailsReplied / stats.emailsSent) * 100).toFixed(1)}% rate`} />
              <StatCard label="Conversions" value={stats.conversions} accent />
              <StatCard label="Revenue" value={fmt(stats.revenue)} accent sub={`Cost: ${fmt(stats.cost)}`} />
              <StatCard label="ROI" value={`${(stats.roi * 100).toFixed(0)}%`} accent={stats.roi > 0} warn={stats.roi < 0} sub="7-day rolling" />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 16, marginBottom: 20 }}>
              {/* Hourly Activity */}
              <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px" }}>
                <SectionHeader title="Hourly Activity — Today" />
                <ResponsiveContainer width="100%" height={180}>
                  <AreaChart data={MOCK_HOURLY} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="leads" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#22c55e" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="emails" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
                    <XAxis dataKey="hour" tick={CHART_STYLE} axisLine={false} tickLine={false} />
                    <YAxis tick={CHART_STYLE} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }}
                      labelStyle={{ color: "#6b7280" }}
                    />
                    <Area type="monotone" dataKey="leads" stroke="#22c55e" fill="url(#leads)" strokeWidth={1.5} name="Leads" />
                    <Area type="monotone" dataKey="emails" stroke="#1d4ed8" fill="url(#emails)" strokeWidth={1.5} name="Emails" />
                    <Area type="monotone" dataKey="failures" stroke="#ef4444" fill="none" strokeWidth={1} strokeDasharray="3 3" name="Failures" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Score Radar */}
              <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px" }}>
                <SectionHeader title="Avg Lead Scores" />
                <ResponsiveContainer width="100%" height={180}>
                  <RadarChart data={MOCK_RADAR}>
                    <PolarGrid stroke="#1f2937" />
                    <PolarAngleAxis dataKey="dim" tick={{ ...CHART_STYLE, fontSize: 9 }} />
                    <Radar dataKey="value" stroke="#22c55e" fill="#22c55e" fillOpacity={0.1} strokeWidth={1.5} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
              {/* Source Performance */}
              <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px" }}>
                <SectionHeader title="Source Performance" />
                <ResponsiveContainer width="100%" height={160}>
                  <BarChart data={MOCK_SOURCES} margin={{ left: -20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
                    <XAxis dataKey="source" tick={{ ...CHART_STYLE, fontSize: 9 }} axisLine={false} tickLine={false} />
                    <YAxis tick={CHART_STYLE} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{ background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }}
                    />
                    <Bar dataKey="leads" fill="#1d4ed8" name="Leads" radius={[1, 1, 0, 0]} />
                    <Bar dataKey="revenue" fill="#22c55e" name="Revenue $" radius={[1, 1, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Queue Status */}
              <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px" }}>
                <SectionHeader title="Queue Status" badge={stats.queueDepth} />
                <div style={{ marginTop: 4 }}>
                  {queues.map(q => <QueueBar key={q.name} stat={q} />)}
                </div>
              </div>
            </div>

            {/* Live Lead Feed */}
            <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px" }}>
              <SectionHeader title="Live Lead Feed" badge={leads.length} />
              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr 90px 90px 60px 90px 80px",
                gap: 8, padding: "4px 12px 8px",
                fontSize: 9, color: "#374151", letterSpacing: "0.12em", textTransform: "uppercase",
                fontFamily: "'IBM Plex Mono', monospace",
              }}>
                <div>Company</div><div>Location</div><div>Source</div>
                <div>Score</div><div>Status</div><div>Time</div>
              </div>
              {leads.map(lead => <LeadRow key={lead.id} lead={lead} />)}
            </div>
          </>
        )}

        {/* ─── AGENTS TAB ─── */}
        {activeTab === "agents" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 20 }}>
              <StatCard label="Active Agents" value={agents.filter(a => a.lifecycle === "ACTIVE").length} accent />
              <StatCard label="Upgrade Recommended" value={agents.filter(a => a.lifecycle === "UPGRADE_RECOMMENDED").length} />
              <StatCard label="Disable Recommended" value={agents.filter(a => a.lifecycle === "DISABLE_RECOMMENDED").length} warn />
              <StatCard label="Disabled" value={agents.filter(a => a.lifecycle === "DISABLED").length} />
            </div>
            <SectionHeader title="Agent Profiles" badge={agents.length} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 }}>
              {agents.map(a => <AgentCard key={a.id} agent={a} />)}
            </div>

            {/* Agent Revenue Chart */}
            <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px", marginTop: 16 }}>
              <SectionHeader title="Revenue vs Cost by Agent" />
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={agents} margin={{ left: -10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
                  <XAxis dataKey="name" tick={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, fill: "#4b5563" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, fill: "#4b5563" }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }} />
                  <Bar dataKey="totalRevenue" fill="#22c55e" name="Revenue" radius={[1, 1, 0, 0]} />
                  <Bar dataKey="totalCost" fill="#374151" name="Cost" radius={[1, 1, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}

        {/* ─── QUEUES TAB ─── */}
        {activeTab === "queues" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 20 }}>
              <StatCard label="Total Queued" value={queues.reduce((s, q) => s + q.waiting, 0)} />
              <StatCard label="Total Active" value={queues.reduce((s, q) => s + q.active, 0)} accent />
              <StatCard label="Total Failed" value={queues.reduce((s, q) => s + q.failed, 0)} warn />
            </div>
            <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px" }}>
              <SectionHeader title="Queue Health" />
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={queues} layout="vertical" margin={{ left: 80, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
                  <XAxis type="number" tick={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, fill: "#4b5563" }} axisLine={false} tickLine={false} />
                  <YAxis dataKey="name" type="category" tick={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, fill: "#6b7280" }} width={80} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }} />
                  <Bar dataKey="waiting" fill="#374151" name="Waiting" stackId="a" />
                  <Bar dataKey="active" fill="#1d4ed8" name="Active" stackId="a" />
                  <Bar dataKey="failed" fill="#991b1b" name="Failed" stackId="a" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}

        {/* ─── LEADS TAB ─── */}
        {activeTab === "leads" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8, marginBottom: 20 }}>
              {["CANDIDATE", "VERIFIED", "SCORED", "OUTREACH_SENT", "CONVERTED"].map(s => (
                <StatCard key={s} label={s.replace(/_/g, " ")} value={leads.filter(l => l.status === s).length}
                  accent={s === "CONVERTED"} />
              ))}
            </div>
            <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
                <SectionHeader title="All Leads" badge={leads.length} />
                <button style={{
                  background: "#14532d", border: "1px solid #166534",
                  color: "#22c55e", padding: "6px 14px", borderRadius: 2,
                  fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
                  letterSpacing: "0.1em", cursor: "pointer",
                }}>
                  ▶ TRIGGER RUN
                </button>
              </div>
              <div style={{
                display: "grid", gridTemplateColumns: "1fr 90px 90px 60px 90px 80px",
                gap: 8, padding: "4px 12px 8px",
                fontSize: 9, color: "#374151", letterSpacing: "0.12em", textTransform: "uppercase",
                fontFamily: "'IBM Plex Mono', monospace",
              }}>
                <div>Company</div><div>Location</div><div>Source</div>
                <div>Score</div><div>Status</div><div>Time</div>
              </div>
              {leads.map(lead => <LeadRow key={lead.id} lead={lead} />)}
            </div>
          </>
        )}
      </div>

      {/* Font import */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #000; }
        ::-webkit-scrollbar-thumb { background: #1f2937; }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
      `}</style>
    </div>
  );
}
