// apps/web/src/pages/agents.tsx
import { useState, useEffect, useCallback } from "react";
import Layout from "@/components/Layout";
import { apiGet, apiPost } from "@/lib/api-client";

interface Agent {
  id: string;
  name: string;
  description?: string;
  lifecycle: string;
  version: string;
  skills: string[];
  sourceAccess: string[];
  verticals: string[];
  spendCap: number;
  stopLoss: number;
  totalRevenue: number;
  totalCost: number;
  roi: number;
  upgradeReason?: string;
  disableReason?: string;
  lastRecommendAt?: string;
  isActive: boolean;
  createdAt: string;
  performanceLogs: Array<{
    date: string;
    leadsDiscovered: number;
    emailsSent: number;
    conversions: number;
    revenue: number;
    cost: number;
    roi: number;
  }>;
  _count: { runs: number; actionLogs: number };
}

const LC_COLORS: Record<string, { text: string; border: string; bg: string }> = {
  CANDIDATE:           { text: "#9ca3af", border: "#374151", bg: "#37415111" },
  ACTIVE:              { text: "#22c55e", border: "#166534", bg: "#14532d22" },
  UPGRADE_RECOMMENDED: { text: "#fbbf24", border: "#92400e", bg: "#78350f22" },
  DISABLE_RECOMMENDED: { text: "#f87171", border: "#991b1b", bg: "#7f1d1d22" },
  DISABLED:            { text: "#374151", border: "#1f2937", bg: "#11182722" },
};

const VALID_TRANSITIONS: Record<string, string[]> = {
  CANDIDATE:           ["ACTIVE", "DISABLED"],
  ACTIVE:              ["UPGRADE_RECOMMENDED", "DISABLE_RECOMMENDED", "DISABLED"],
  UPGRADE_RECOMMENDED: ["ACTIVE", "DISABLED"],
  DISABLE_RECOMMENDED: ["ACTIVE", "DISABLED"],
  DISABLED:            [],
};

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Agent | null>(null);
  const [lcTarget, setLcTarget] = useState("");
  const [lcReason, setLcReason] = useState("");
  const [lcError, setLcError] = useState("");
  const [lcLoading, setLcLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await apiGet<Agent[]>("/api/agents");
    if (data) setAgents(data);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function applyLifecycle() {
    if (!selected || !lcTarget) return;
    if ((lcTarget === "DISABLED" || lcTarget === "DISABLE_RECOMMENDED") && !lcReason) {
      setLcError("Reason is required when disabling an agent");
      return;
    }
    setLcLoading(true);
    setLcError("");
    const { error } = await apiPost(`/api/agents/${selected.id}/lifecycle`, {
      lifecycle: lcTarget,
      reason: lcReason || undefined,
    });
    if (error) {
      setLcError(error);
    } else {
      await load();
      setSelected(null);
      setLcTarget("");
      setLcReason("");
    }
    setLcLoading(false);
  }

  const summary = {
    active: agents.filter(a => a.lifecycle === "ACTIVE").length,
    upgradeRec: agents.filter(a => a.lifecycle === "UPGRADE_RECOMMENDED").length,
    disableRec: agents.filter(a => a.lifecycle === "DISABLE_RECOMMENDED").length,
    disabled: agents.filter(a => a.lifecycle === "DISABLED").length,
  };

  return (
    <Layout title="Agents">
      <style>{`@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap'); * { box-sizing: border-box; } select option { background: #0d1117; }`}</style>

      {/* Summary row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 16 }}>
        {[
          { label: "ACTIVE", val: summary.active, color: "#22c55e" },
          { label: "UPGRADE REC.", val: summary.upgradeRec, color: "#f59e0b" },
          { label: "DISABLE REC.", val: summary.disableRec, color: "#ef4444" },
          { label: "DISABLED", val: summary.disabled, color: "#374151" },
        ].map(({ label, val, color }) => (
          <div key={label} style={{
            background: "rgba(0,0,0,0.5)", border: "1px solid #1f2937",
            borderRadius: 2, padding: "12px 16px",
          }}>
            <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", marginBottom: 6 }}>{label}</div>
            <div style={{ fontSize: 28, fontWeight: 700, color }}>{val}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 16 }}>
        {/* Agent list */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          {loading ? (
            <div style={{ color: "#374151", fontSize: 11, padding: 20 }}>LOADING...</div>
          ) : agents.map(agent => {
            const lc = LC_COLORS[agent.lifecycle] ?? LC_COLORS.CANDIDATE;
            const roiPositive = Number(agent.roi) >= 0;
            const sel = selected?.id === agent.id;
            return (
              <div
                key={agent.id}
                onClick={() => { setSelected(sel ? null : agent); setLcTarget(""); setLcReason(""); setLcError(""); }}
                style={{
                  background: sel ? "rgba(34,197,94,0.04)" : "rgba(0,0,0,0.5)",
                  border: `1px solid ${sel ? "#22c55e44" : "#1f2937"}`,
                  borderRadius: 2, padding: 16, cursor: "pointer",
                  transition: "all 0.12s",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                  <div>
                    <div style={{ color: "#e5e7eb", fontSize: 14, fontWeight: 600 }}>{agent.name}</div>
                    <div style={{ color: "#4b5563", fontSize: 10, marginTop: 2 }}>v{agent.version} · {agent._count.runs} runs</div>
                  </div>
                  <span style={{
                    color: lc.text, border: `1px solid ${lc.border}`, background: lc.bg,
                    borderRadius: 2, padding: "3px 8px", fontSize: 9, letterSpacing: "0.1em",
                  }}>
                    {agent.lifecycle.replace(/_/g, " ")}
                  </span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
                  {[
                    { label: "REVENUE", val: `$${Number(agent.totalRevenue).toLocaleString()}`, color: "#22c55e" },
                    { label: "COST", val: `$${Number(agent.totalCost).toLocaleString()}`, color: "#9ca3af" },
                    { label: "ROI", val: `${roiPositive ? "+" : ""}${(Number(agent.roi) * 100).toFixed(0)}%`, color: roiPositive ? "#22c55e" : "#ef4444" },
                    { label: "SPEND CAP", val: `$${Number(agent.spendCap).toLocaleString()}`, color: "#6b7280" },
                  ].map(({ label, val, color }) => (
                    <div key={label}>
                      <div style={{ fontSize: 9, color: "#374151", marginBottom: 3, letterSpacing: "0.1em" }}>{label}</div>
                      <div style={{ fontSize: 15, fontWeight: 700, color }}>{val}</div>
                    </div>
                  ))}
                </div>

                {(agent.lifecycle === "UPGRADE_RECOMMENDED" || agent.lifecycle === "DISABLE_RECOMMENDED") && (
                  <div style={{
                    marginTop: 12, padding: "6px 10px",
                    background: agent.lifecycle === "DISABLE_RECOMMENDED" ? "#7f1d1d22" : "#78350f22",
                    border: `1px solid ${agent.lifecycle === "DISABLE_RECOMMENDED" ? "#991b1b" : "#92400e"}`,
                    borderRadius: 2, fontSize: 10,
                    color: agent.lifecycle === "DISABLE_RECOMMENDED" ? "#fca5a5" : "#fcd34d",
                  }}>
                    ⚠ System recommendation: {agent.lifecycle === "DISABLE_RECOMMENDED" ? agent.disableReason : agent.upgradeReason}
                  </div>
                )}

                {/* Skills & sources */}
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 10 }}>
                  {[...(agent.sourceAccess as string[])].map(s => (
                    <span key={s} style={{
                      background: "#0d1117", border: "1px solid #1f2937",
                      color: "#4b5563", borderRadius: 2, padding: "1px 6px", fontSize: 9,
                    }}>{s}</span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Lifecycle panel */}
        {selected && (
          <div style={{
            width: 260, flexShrink: 0,
            background: "rgba(0,0,0,0.6)", border: "1px solid #1f2937",
            borderRadius: 2, padding: 16, fontSize: 11, alignSelf: "flex-start",
          }}>
            <div style={{ color: "#9ca3af", fontSize: 10, letterSpacing: "0.12em", marginBottom: 12 }}>
              LIFECYCLE CONTROL
            </div>
            <div style={{ color: "#e5e7eb", fontWeight: 600, marginBottom: 4 }}>{selected.name}</div>
            <div style={{ color: "#4b5563", fontSize: 10, marginBottom: 16 }}>
              Current: {selected.lifecycle}
            </div>

            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 9, color: "#374151", letterSpacing: "0.12em", marginBottom: 4 }}>TRANSITION TO</div>
              <select
                value={lcTarget}
                onChange={e => setLcTarget(e.target.value)}
                style={{
                  width: "100%", background: "#0d1117", border: "1px solid #1f2937",
                  borderRadius: 2, color: "#9ca3af", padding: "7px 10px", fontSize: 11,
                  fontFamily: "'IBM Plex Mono', monospace",
                }}
              >
                <option value="">— Select —</option>
                {(VALID_TRANSITIONS[selected.lifecycle] ?? []).map(t => (
                  <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
                ))}
              </select>
              {VALID_TRANSITIONS[selected.lifecycle]?.length === 0 && (
                <div style={{ color: "#374151", fontSize: 10, marginTop: 6 }}>
                  No transitions available (DISABLED is terminal).
                </div>
              )}
            </div>

            {lcTarget && (
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 9, color: "#374151", letterSpacing: "0.12em", marginBottom: 4 }}>
                  REASON {lcTarget === "DISABLED" ? "(REQUIRED)" : "(OPTIONAL)"}
                </div>
                <textarea
                  value={lcReason}
                  onChange={e => setLcReason(e.target.value)}
                  rows={3}
                  placeholder="Explain the reason..."
                  style={{
                    width: "100%", background: "#0d1117", border: "1px solid #1f2937",
                    borderRadius: 2, color: "#9ca3af", padding: "7px 10px", fontSize: 11,
                    fontFamily: "'IBM Plex Mono', monospace", resize: "vertical", outline: "none",
                  }}
                />
              </div>
            )}

            {lcError && (
              <div style={{
                background: "#7f1d1d22", border: "1px solid #991b1b",
                borderRadius: 2, padding: "6px 10px",
                color: "#fca5a5", fontSize: 10, marginBottom: 10,
              }}>⚠ {lcError}</div>
            )}

            <button
              onClick={applyLifecycle}
              disabled={!lcTarget || lcLoading}
              style={{
                width: "100%", background: lcLoading ? "#166534" : "#14532d",
                border: "1px solid #166534", borderRadius: 2, color: "#22c55e",
                padding: "8px", fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 10, letterSpacing: "0.12em", cursor: !lcTarget || lcLoading ? "not-allowed" : "pointer",
              }}
            >
              {lcLoading ? "APPLYING..." : "APPLY TRANSITION"}
            </button>
            <div style={{ fontSize: 9, color: "#1f2937", marginTop: 8 }}>
              All lifecycle changes are logged. Agents are never deleted.
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
