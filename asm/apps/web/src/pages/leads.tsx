// apps/web/src/pages/leads.tsx
import { useState, useEffect, useCallback } from "react";
import Layout from "@/components/Layout";
import { apiGet, apiPost } from "@/lib/api-client";
import { timeAgo } from "@asm/shared";

interface Lead {
  id: string;
  companyName: string;
  contactName?: string;
  email?: string;
  phone?: string;
  website?: string;
  vertical: string;
  source: string;
  city?: string;
  state?: string;
  status: string;
  scoreTotal?: number;
  scoreSellability?: number;
  scoreUrgency?: number;
  scorePain?: number;
  scoreContactability?: number;
  scoreTimeToCash?: number;
  retryCount: number;
  lastError?: string;
  createdAt: string;
  _count?: { emailEvents: number; tasks: number };
}

interface LeadsResponse {
  data: Lead[];
  pagination: { page: number; limit: number; total: number };
}

const STATUS_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  CANDIDATE:        { bg: "#1f293722", border: "#374151", text: "#6b7280" },
  VERIFIED:         { bg: "#1e3a8a22", border: "#1d4ed8", text: "#60a5fa" },
  ENRICHED:         { bg: "#4c1d9522", border: "#7c3aed", text: "#a78bfa" },
  SCORED:           { bg: "#164e6322", border: "#0e7490", text: "#22d3ee" },
  OUTREACH_QUEUED:  { bg: "#78350f22", border: "#b45309", text: "#fbbf24" },
  OUTREACH_SENT:    { bg: "#14532d22", border: "#15803d", text: "#4ade80" },
  REPLIED:          { bg: "#14532d44", border: "#16a34a", text: "#22c55e" },
  CONVERTED:        { bg: "#14532d66", border: "#22c55e", text: "#86efac" },
  DISQUALIFIED:     { bg: "#7f1d1d22", border: "#991b1b", text: "#f87171" },
  SUPPRESSED:       { bg: "#11182722", border: "#374151", text: "#374151" },
};

const SOURCES = ["", "google_maps", "linkedin", "facebook", "tdlr"];
const STATUSES = ["", "CANDIDATE", "VERIFIED", "SCORED", "OUTREACH_SENT", "REPLIED", "CONVERTED", "DISQUALIFIED"];

function ScoreBadge({ score }: { score?: number }) {
  if (!score && score !== 0) return <span style={{ color: "#374151" }}>—</span>;
  const color = score >= 80 ? "#22c55e" : score >= 60 ? "#f59e0b" : "#ef4444";
  return (
    <span style={{
      color, fontWeight: 700, fontSize: 13,
      textShadow: `0 0 6px ${color}44`,
    }}>{score}</span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const c = STATUS_COLORS[status] ?? STATUS_COLORS.CANDIDATE;
  return (
    <span style={{
      background: c.bg, border: `1px solid ${c.border}`, color: c.text,
      borderRadius: 2, padding: "2px 7px", fontSize: 9,
      letterSpacing: "0.08em", whiteSpace: "nowrap",
    }}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ status: "", source: "", vertical: "", minScore: "" });
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Lead | null>(null);

  const LIMIT = 25;

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (filters.status)   params.set("status", filters.status);
    if (filters.source)   params.set("source", filters.source);
    if (filters.vertical) params.set("vertical", filters.vertical);
    if (filters.minScore) params.set("minScore", filters.minScore);

    const { data } = await apiGet<LeadsResponse>(`/api/leads?${params}`);
    if (data) {
      setLeads(data.data);
      setTotal(data.pagination.total);
    }
    setLoading(false);
  }, [page, filters]);

  useEffect(() => { load(); }, [load]);

  async function loadDetail(id: string) {
    setSelected(id);
    const { data } = await apiGet<Lead>(`/api/leads/${id}`);
    if (data) setDetail(data);
  }

  const totalPages = Math.ceil(total / LIMIT);

  return (
    <Layout title="Leads">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap');
        * { box-sizing: border-box; }
        select, input { outline: none; }
        select option { background: #0d1117; }
      `}</style>

      {/* Filters */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {[
          { label: "STATUS", key: "status", options: STATUSES },
          { label: "SOURCE", key: "source", options: SOURCES },
        ].map(({ label, key, options }) => (
          <div key={key}>
            <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 3 }}>{label}</div>
            <select
              value={filters[key as keyof typeof filters]}
              onChange={e => { setFilters(f => ({ ...f, [key]: e.target.value })); setPage(1); }}
              style={{
                background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2,
                color: "#9ca3af", padding: "6px 10px", fontSize: 11,
                fontFamily: "'IBM Plex Mono', monospace", cursor: "pointer",
              }}
            >
              {options.map(o => <option key={o} value={o}>{o || "ALL"}</option>)}
            </select>
          </div>
        ))}
        <div>
          <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 3 }}>MIN SCORE</div>
          <input
            type="number" min="0" max="100"
            value={filters.minScore}
            onChange={e => { setFilters(f => ({ ...f, minScore: e.target.value })); setPage(1); }}
            placeholder="0–100"
            style={{
              background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2,
              color: "#9ca3af", padding: "6px 10px", fontSize: 11, width: 80,
              fontFamily: "'IBM Plex Mono', monospace",
            }}
          />
        </div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "flex-end" }}>
          <div style={{ fontSize: 10, color: "#374151" }}>
            {total.toLocaleString()} total leads
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 16 }}>
        {/* Table */}
        <div style={{
          flex: 1, background: "rgba(0,0,0,0.5)",
          border: "1px solid #111827", borderRadius: 2, overflow: "hidden",
        }}>
          {/* Header */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "1fr 80px 90px 60px 120px 70px 70px",
            gap: 8, padding: "8px 12px",
            fontSize: 9, color: "#374151", letterSpacing: "0.12em",
            textTransform: "uppercase", borderBottom: "1px solid #0d1117",
          }}>
            <div>Company</div><div>Location</div><div>Source</div>
            <div>Score</div><div>Status</div><div>Emails</div><div>Age</div>
          </div>

          {loading ? (
            <div style={{ padding: 24, textAlign: "center", color: "#374151", fontSize: 11 }}>
              LOADING...
            </div>
          ) : leads.length === 0 ? (
            <div style={{ padding: 24, textAlign: "center", color: "#374151", fontSize: 11 }}>
              NO LEADS MATCH FILTERS
            </div>
          ) : leads.map(lead => (
            <div
              key={lead.id}
              onClick={() => loadDetail(lead.id)}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 80px 90px 60px 120px 70px 70px",
                gap: 8, padding: "8px 12px",
                borderBottom: "1px solid #0d1117",
                cursor: "pointer", fontSize: 11,
                background: selected === lead.id ? "rgba(34,197,94,0.04)" : "transparent",
                borderLeft: selected === lead.id ? "2px solid #22c55e" : "2px solid transparent",
                transition: "background 0.1s",
              }}
              onMouseEnter={e => { if (selected !== lead.id) e.currentTarget.style.background = "#0d1117"; }}
              onMouseLeave={e => { if (selected !== lead.id) e.currentTarget.style.background = "transparent"; }}
            >
              <div style={{ overflow: "hidden" }}>
                <div style={{ color: "#d1d5db", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
                  {lead.companyName}
                </div>
                <div style={{ color: "#374151", fontSize: 9 }}>{lead.vertical}</div>
              </div>
              <div style={{ color: "#6b7280", fontSize: 10 }}>
                {lead.city}{lead.state ? `, ${lead.state}` : ""}
              </div>
              <div style={{ color: "#4b5563", fontSize: 10 }}>
                {lead.source.replace("_", " ")}
              </div>
              <div><ScoreBadge score={lead.scoreTotal} /></div>
              <div><StatusBadge status={lead.status} /></div>
              <div style={{ color: "#4b5563", fontSize: 10 }}>
                {lead._count?.emailEvents ?? 0}
              </div>
              <div style={{ color: "#374151", fontSize: 10 }}>
                {timeAgo(lead.createdAt)}
              </div>
            </div>
          ))}

          {/* Pagination */}
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "10px 12px", borderTop: "1px solid #0d1117",
          }}>
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              style={{
                background: "none", border: "1px solid #1f2937", borderRadius: 2,
                color: page === 1 ? "#1f2937" : "#6b7280", padding: "4px 12px",
                fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, cursor: page === 1 ? "default" : "pointer",
              }}
            >◀ PREV</button>
            <span style={{ fontSize: 10, color: "#374151" }}>
              {page} / {totalPages || 1}
            </span>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              style={{
                background: "none", border: "1px solid #1f2937", borderRadius: 2,
                color: page >= totalPages ? "#1f2937" : "#6b7280", padding: "4px 12px",
                fontFamily: "'IBM Plex Mono', monospace", fontSize: 10, cursor: page >= totalPages ? "default" : "pointer",
              }}
            >NEXT ▶</button>
          </div>
        </div>

        {/* Detail Panel */}
        {detail && (
          <div style={{
            width: 300, background: "rgba(0,0,0,0.6)",
            border: "1px solid #1f2937", borderRadius: 2, padding: 16,
            flexShrink: 0, fontSize: 11,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
              <span style={{ color: "#9ca3af", fontSize: 10, letterSpacing: "0.12em" }}>LEAD DETAIL</span>
              <button onClick={() => { setSelected(null); setDetail(null); }}
                style={{ background: "none", border: "none", color: "#374151", cursor: "pointer", fontSize: 14 }}>
                ✕
              </button>
            </div>

            <div style={{ color: "#e5e7eb", fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{detail.companyName}</div>
            <StatusBadge status={detail.status} />

            <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              {[
                ["Contact", detail.contactName],
                ["Email", detail.email],
                ["Phone", detail.phone],
                ["Website", detail.website],
                ["Location", [detail.city, detail.state].filter(Boolean).join(", ")],
                ["Vertical", detail.vertical],
                ["Source", detail.source],
              ].filter(([, v]) => v).map(([label, value]) => (
                <div key={label as string}>
                  <div style={{ fontSize: 9, color: "#374151", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 2 }}>{label}</div>
                  <div style={{ color: "#9ca3af", wordBreak: "break-all" }}>{value}</div>
                </div>
              ))}
            </div>

            {/* Score breakdown */}
            {detail.scoreTotal !== undefined && (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 9, color: "#374151", letterSpacing: "0.12em", textTransform: "uppercase", marginBottom: 8 }}>
                  SCORES
                </div>
                {[
                  ["Total", detail.scoreTotal],
                  ["Sellability", detail.scoreSellability],
                  ["Urgency", detail.scoreUrgency],
                  ["Pain", detail.scorePain],
                  ["Contactability", detail.scoreContactability],
                  ["Time-to-Cash", detail.scoreTimeToCash],
                ].map(([label, val]) => (
                  <div key={label as string} style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ color: "#4b5563", fontSize: 10 }}>{label}</span>
                    <ScoreBadge score={val as number} />
                  </div>
                ))}
              </div>
            )}

            {detail.retryCount > 0 && (
              <div style={{
                marginTop: 12, padding: "6px 10px",
                background: "#78350f22", border: "1px solid #92400e",
                borderRadius: 2, fontSize: 10, color: "#fcd34d",
              }}>
                ↺ {detail.retryCount} retries
                {detail.lastError && <div style={{ color: "#f87171", marginTop: 4, fontSize: 9 }}>{detail.lastError}</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
