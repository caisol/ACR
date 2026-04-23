// apps/web/src/pages/reports.tsx
import { useState, useEffect, useCallback, useRef } from "react";
import Layout from "@/components/Layout";
import { apiGet, apiPost } from "@/lib/api-client";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";

interface ReportJob {
  id: string;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
  timezone: string;
  generatedAt?: string;
  createdAt: string;
  result?: ReportResult;
  requestedByUser?: { name: string };
}

interface ReportResult {
  meta: { type: string; startDate: string; endDate: string; timezone: string; generatedAt: string; durationMs: number };
  summary: {
    leadsDiscovered: number; leadsVerified: number; leadsScored: number;
    emailsSent: number; emailsOpened: number; emailsReplied: number; emailsFailed: number;
    tasksCreated: number; totalRetries: number; totalFailures: number; conversions: number;
    totalRevenue: number; totalCost: number; roi: number;
  };
  byAgent: Array<{ agentName: string; revenue: number; cost: number; roi: number; leadsDiscovered: number; emailsSent: number }>;
  bySource: Array<{ source: string; leadsDiscovered: number; costPerLead: number; revenuePerLead: number }>;
  hourlyActivity?: Array<{ hour: string; leadsDiscovered: number; emailsSent: number; failures: number }>;
  topLeads: Array<{ companyName: string; vertical: string; scoreTotal: number; status: string }>;
}

const CHART_STYLE = { fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, fill: "#4b5563" };
const TT_STYLE = { background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2, fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 };

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportJob[]>([]);
  const [selected, setSelected] = useState<ReportJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [reportType, setReportType] = useState("same_day");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [timezone, setTimezone] = useState("America/Chicago");
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  const load = useCallback(async () => {
    const { data } = await apiGet<{ data: ReportJob[] }>("/api/reports?limit=20");
    if (data) setReports(data.data);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function pollReport(id: string) {
    pollRef.current = setInterval(async () => {
      const { data } = await apiGet<ReportJob>(`/api/reports/${id}`);
      if (data && (data.status === "COMPLETED" || data.status === "FAILED")) {
        clearInterval(pollRef.current!);
        setSelected(data);
        await load();
      }
    }, 2000);
  }

  async function generateReport() {
    setGenerating(true);
    const body: Record<string, unknown> = { type: reportType, timezone };
    if (reportType === "custom_range") {
      body.startDate = startDate;
      body.endDate = endDate;
    }
    const { data } = await apiPost<{ id: string }>("/api/reports", body);
    if (data) {
      await load();
      pollReport(data.id);
    }
    setGenerating(false);
  }

  async function viewReport(id: string) {
    const { data } = await apiGet<ReportJob>(`/api/reports/${id}`);
    if (data) setSelected(data);
  }

  const r = selected?.result;
  const s = r?.summary;

  return (
    <Layout title="Reports">
      <style>{`@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap'); * { box-sizing: border-box; } select option { background: #0d1117; }`}</style>

      <div style={{ display: "flex", gap: 16 }}>
        {/* Left: generate + list */}
        <div style={{ width: 320, flexShrink: 0 }}>
          {/* Generator */}
          <div style={{
            background: "rgba(0,0,0,0.5)", border: "1px solid #1f2937",
            borderRadius: 2, padding: 16, marginBottom: 12,
          }}>
            <div style={{ fontSize: 10, color: "#9ca3af", letterSpacing: "0.15em", marginBottom: 12 }}>GENERATE REPORT</div>

            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>TYPE</div>
              <select value={reportType} onChange={e => setReportType(e.target.value)} style={{
                width: "100%", background: "#0d1117", border: "1px solid #1f2937",
                borderRadius: 2, color: "#9ca3af", padding: "7px 10px", fontSize: 11,
                fontFamily: "'IBM Plex Mono', monospace",
              }}>
                <option value="same_day">Same-Day (today)</option>
                <option value="hourly">Last Hour</option>
                <option value="custom_range">Custom Range</option>
              </select>
            </div>

            {reportType === "custom_range" && (
              <>
                {[{ label: "START DATE/TIME", val: startDate, set: setStartDate }, { label: "END DATE/TIME", val: endDate, set: setEndDate }].map(({ label, val, set }) => (
                  <div key={label} style={{ marginBottom: 10 }}>
                    <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>{label}</div>
                    <input type="datetime-local" value={val} onChange={e => set(e.target.value)}
                      style={{ width: "100%", background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2, color: "#9ca3af", padding: "7px 10px", fontSize: 11, fontFamily: "'IBM Plex Mono', monospace", outline: "none" }} />
                  </div>
                ))}
              </>
            )}

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>TIMEZONE</div>
              <select value={timezone} onChange={e => setTimezone(e.target.value)} style={{
                width: "100%", background: "#0d1117", border: "1px solid #1f2937",
                borderRadius: 2, color: "#9ca3af", padding: "7px 10px", fontSize: 11,
                fontFamily: "'IBM Plex Mono', monospace",
              }}>
                {["America/Chicago", "America/New_York", "America/Los_Angeles", "America/Denver", "UTC"].map(tz => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>

            <button onClick={generateReport} disabled={generating} style={{
              width: "100%", background: "#14532d", border: "1px solid #166534",
              borderRadius: 2, color: "#22c55e", padding: "8px",
              fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
              letterSpacing: "0.12em", cursor: generating ? "not-allowed" : "pointer",
            }}>
              {generating ? "QUEUING..." : "▣ GENERATE"}
            </button>
          </div>

          {/* Report list */}
          <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2 }}>
            {loading ? (
              <div style={{ padding: 16, color: "#374151", fontSize: 11 }}>LOADING...</div>
            ) : reports.length === 0 ? (
              <div style={{ padding: 16, color: "#374151", fontSize: 11 }}>NO REPORTS YET</div>
            ) : reports.map(rep => {
              const sc = rep.status === "COMPLETED" ? "#22c55e" : rep.status === "FAILED" ? "#ef4444" : rep.status === "RUNNING" ? "#1d4ed8" : "#6b7280";
              return (
                <div key={rep.id} onClick={() => viewReport(rep.id)} style={{
                  padding: "10px 12px", borderBottom: "1px solid #0d1117",
                  cursor: "pointer", fontSize: 11,
                  background: selected?.id === rep.id ? "rgba(34,197,94,0.04)" : "transparent",
                }}
                  onMouseEnter={e => { if (selected?.id !== rep.id) e.currentTarget.style.background = "#0d1117"; }}
                  onMouseLeave={e => { if (selected?.id !== rep.id) e.currentTarget.style.background = "transparent"; }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#9ca3af" }}>{rep.type.replace(/_/g, " ")}</span>
                    <span style={{ color: sc, fontSize: 9 }}>
                      {rep.status === "RUNNING" ? "● " : ""}{rep.status}
                    </span>
                  </div>
                  <div style={{ color: "#374151", fontSize: 10, marginTop: 3 }}>
                    {new Date(rep.startDate).toLocaleDateString()} — {new Date(rep.endDate).toLocaleDateString()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: report result */}
        <div style={{ flex: 1 }}>
          {!selected ? (
            <div style={{ color: "#374151", fontSize: 11, padding: 40, textAlign: "center" }}>
              ← Generate or select a report to view results
            </div>
          ) : selected.status === "PENDING" || selected.status === "RUNNING" ? (
            <div style={{ color: "#6b7280", fontSize: 11, padding: 40, textAlign: "center" }}>
              ● Report is generating... auto-updating
            </div>
          ) : selected.status === "FAILED" ? (
            <div style={{ color: "#ef4444", fontSize: 11, padding: 20 }}>
              ⚠ Report failed. Please regenerate.
            </div>
          ) : s && r ? (
            <>
              {/* Summary KPIs */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 16 }}>
                {[
                  { label: "LEADS FOUND", val: s.leadsDiscovered, sub: `${s.leadsVerified} verified` },
                  { label: "EMAILS SENT", val: s.emailsSent, sub: `${s.emailsOpened} opened · ${s.emailsReplied} replied` },
                  { label: "CONVERSIONS", val: s.conversions, accent: true },
                  { label: "ROI", val: `${s.roi > 0 ? "+" : ""}${(s.roi * 100).toFixed(0)}%`, accent: s.roi > 0 },
                ].map(({ label, val, sub, accent }) => (
                  <div key={label} style={{
                    background: "rgba(0,0,0,0.5)", border: `1px solid ${accent ? "#166534" : "#111827"}`,
                    borderRadius: 2, padding: "12px 16px",
                  }}>
                    <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", marginBottom: 6 }}>{label}</div>
                    <div style={{ fontSize: 24, fontWeight: 700, color: accent ? "#22c55e" : "#e5e7eb" }}>{val}</div>
                    {sub && <div style={{ fontSize: 10, color: "#374151", marginTop: 3 }}>{sub}</div>}
                  </div>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 16 }}>
                {[
                  { label: "REVENUE", val: `$${s.totalRevenue.toLocaleString()}`, color: "#22c55e" },
                  { label: "COST", val: `$${s.totalCost.toLocaleString()}`, color: "#9ca3af" },
                  { label: "RETRIES / FAILURES", val: `${s.totalRetries} / ${s.totalFailures}`, color: s.totalFailures > 10 ? "#ef4444" : "#6b7280" },
                ].map(({ label, val, color }) => (
                  <div key={label} style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "12px 16px" }}>
                    <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", marginBottom: 6 }}>{label}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color }}>{val}</div>
                  </div>
                ))}
              </div>

              {/* Hourly chart */}
              {r.hourlyActivity && r.hourlyActivity.length > 0 && (
                <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: 16, marginBottom: 12 }}>
                  <div style={{ fontSize: 10, color: "#6b7280", letterSpacing: "0.15em", marginBottom: 12 }}>HOURLY ACTIVITY</div>
                  <ResponsiveContainer width="100%" height={140}>
                    <AreaChart data={r.hourlyActivity}>
                      <defs>
                        <linearGradient id="gl" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#22c55e" stopOpacity={0.15} />
                          <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
                      <XAxis dataKey="hour" tick={CHART_STYLE} axisLine={false} tickLine={false} />
                      <YAxis tick={CHART_STYLE} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={TT_STYLE} />
                      <Area type="monotone" dataKey="leadsDiscovered" stroke="#22c55e" fill="url(#gl)" strokeWidth={1.5} name="Leads" />
                      <Area type="monotone" dataKey="emailsSent" stroke="#1d4ed8" fill="none" strokeWidth={1.5} name="Emails" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* By Agent */}
              {r.byAgent.length > 0 && (
                <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: 16, marginBottom: 12 }}>
                  <div style={{ fontSize: 10, color: "#6b7280", letterSpacing: "0.15em", marginBottom: 12 }}>REVENUE BY AGENT</div>
                  <ResponsiveContainer width="100%" height={120}>
                    <BarChart data={r.byAgent} margin={{ left: -15 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
                      <XAxis dataKey="agentName" tick={CHART_STYLE} axisLine={false} tickLine={false} />
                      <YAxis tick={CHART_STYLE} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={TT_STYLE} />
                      <Bar dataKey="revenue" fill="#22c55e" name="Revenue" radius={[1, 1, 0, 0]} />
                      <Bar dataKey="cost" fill="#374151" name="Cost" radius={[1, 1, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Top leads */}
              {r.topLeads.length > 0 && (
                <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: 16 }}>
                  <div style={{ fontSize: 10, color: "#6b7280", letterSpacing: "0.15em", marginBottom: 10 }}>TOP LEADS BY SCORE</div>
                  {r.topLeads.slice(0, 8).map((lead, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #0d1117", fontSize: 11 }}>
                      <div>
                        <span style={{ color: "#d1d5db" }}>{lead.companyName}</span>
                        <span style={{ color: "#374151", marginLeft: 8, fontSize: 10 }}>{lead.vertical}</span>
                      </div>
                      <div style={{ display: "flex", gap: 12 }}>
                        <span style={{
                          color: lead.scoreTotal >= 80 ? "#22c55e" : lead.scoreTotal >= 60 ? "#f59e0b" : "#ef4444",
                          fontWeight: 700,
                        }}>{lead.scoreTotal}</span>
                        <span style={{ color: "#374151", fontSize: 10 }}>{lead.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ marginTop: 10, fontSize: 10, color: "#1f2937" }}>
                Generated in {r.meta.durationMs}ms · {r.meta.timezone}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </Layout>
  );
}
