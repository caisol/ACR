// apps/web/src/pages/policies.tsx
import { useState, useEffect, useCallback } from "react";
import Layout from "@/components/Layout";
import { apiGet, apiPost, apiPatch } from "@/lib/api-client";

interface SpendControl { id: string; type: string; limitAmount: number; spentAmount: number; isTripped: boolean; }
interface Policy {
  id: string;
  name: string;
  description?: string;
  vertical: string;
  source: string;
  dorkTemplate: string;
  maxLeadsPerRun: number;
  maxCostPerRun: number;
  dailySpendCap: number;
  stopLossAmount: number;
  minScoreToEmail: number;
  priority: number;
  cronSchedule?: string;
  status: string;
  createdAt: string;
  spendControls: SpendControl[];
  _count: { runs: number };
}

const SOURCES = ["google_maps", "linkedin", "facebook", "tdlr"];
const STATUS_COLOR: Record<string, string> = { ACTIVE: "#22c55e", PAUSED: "#f59e0b", DISABLED: "#374151" };

const BLANK_FORM = {
  name: "", description: "", vertical: "", source: "google_maps",
  dorkTemplate: "{vertical} near {city} Texas",
  maxLeadsPerRun: 50, maxCostPerRun: 10, dailySpendCap: 100,
  stopLossAmount: 500, minScoreToEmail: 65, priority: 5, cronSchedule: "0 9 * * 1-5",
};

export default function PoliciesPage() {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(BLANK_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Policy | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await apiGet<Policy[]>("/api/policies");
    if (data) setPolicies(data);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function savePolicy() {
    setSaving(true);
    setError("");
    const { error } = await apiPost("/api/policies", form);
    if (error) {
      setError(error);
    } else {
      setShowForm(false);
      setForm(BLANK_FORM);
      await load();
    }
    setSaving(false);
  }

  async function toggleStatus(policy: Policy) {
    const newStatus = policy.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    await apiPatch(`/api/policies/${policy.id}`, { status: newStatus });
    await load();
  }

  function F(key: keyof typeof form, type: "text" | "number" = "text") {
    return {
      value: form[key],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        setForm(f => ({ ...f, [key]: type === "number" ? Number(e.target.value) : e.target.value })),
    };
  }

  const inputStyle: React.CSSProperties = {
    width: "100%", background: "#0d1117", border: "1px solid #1f2937",
    borderRadius: 2, color: "#9ca3af", padding: "7px 10px", fontSize: 11,
    fontFamily: "'IBM Plex Mono', monospace", outline: "none",
  };

  return (
    <Layout title="Policies">
      <style>{`@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap'); * { box-sizing: border-box; } select option { background: #0d1117; }`}</style>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 10, color: "#374151" }}>{policies.length} policies</div>
        <button onClick={() => setShowForm(!showForm)} style={{
          background: showForm ? "#0d1117" : "#14532d", border: "1px solid #166534",
          borderRadius: 2, color: "#22c55e", padding: "7px 16px",
          fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
          letterSpacing: "0.12em", cursor: "pointer",
        }}>
          {showForm ? "✕ CANCEL" : "+ NEW POLICY"}
        </button>
      </div>

      {/* Create form */}
      {showForm && (
        <div style={{
          background: "rgba(0,0,0,0.6)", border: "1px solid #1f2937",
          borderRadius: 2, padding: 20, marginBottom: 16,
        }}>
          <div style={{ fontSize: 10, color: "#9ca3af", letterSpacing: "0.15em", marginBottom: 16 }}>NEW POLICY</div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
            {[
              { label: "NAME *", key: "name" },
              { label: "VERTICAL *", key: "vertical" },
              { label: "DESCRIPTION", key: "description" },
              { label: "CRON SCHEDULE", key: "cronSchedule" },
            ].map(({ label, key }) => (
              <div key={key}>
                <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>{label}</div>
                <input {...F(key as keyof typeof form)} style={inputStyle} />
              </div>
            ))}
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>SOURCE *</div>
            <select {...F("source")} style={inputStyle}>
              {SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>
              DORK TEMPLATE * — use {"{city}"} and {"{vertical}"}
            </div>
            <textarea {...F("dorkTemplate")} rows={2}
              style={{ ...inputStyle, resize: "vertical" }} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12, marginBottom: 16 }}>
            {[
              { label: "MAX LEADS/RUN", key: "maxLeadsPerRun" },
              { label: "MAX COST/RUN $", key: "maxCostPerRun" },
              { label: "DAILY CAP $", key: "dailySpendCap" },
              { label: "STOP LOSS $", key: "stopLossAmount" },
              { label: "MIN SCORE", key: "minScoreToEmail" },
            ].map(({ label, key }) => (
              <div key={key}>
                <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>{label}</div>
                <input type="number" {...F(key as keyof typeof form, "number")} style={inputStyle} />
              </div>
            ))}
          </div>

          {error && (
            <div style={{
              background: "#7f1d1d22", border: "1px solid #991b1b",
              borderRadius: 2, padding: "7px 10px",
              color: "#fca5a5", fontSize: 11, marginBottom: 12,
            }}>⚠ {error}</div>
          )}

          <button onClick={savePolicy} disabled={saving} style={{
            background: "#14532d", border: "1px solid #166534", borderRadius: 2,
            color: "#22c55e", padding: "8px 20px",
            fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
            letterSpacing: "0.12em", cursor: saving ? "not-allowed" : "pointer",
          }}>
            {saving ? "SAVING..." : "✓ CREATE POLICY"}
          </button>
        </div>
      )}

      {/* Policy list */}
      {loading ? (
        <div style={{ color: "#374151", fontSize: 11, padding: 20 }}>LOADING...</div>
      ) : policies.length === 0 ? (
        <div style={{ color: "#374151", fontSize: 11, padding: 20 }}>NO POLICIES — CREATE ONE ABOVE</div>
      ) : policies.map(policy => {
        const tripped = policy.spendControls?.some(c => c.isTripped);
        return (
          <div key={policy.id} style={{
            background: "rgba(0,0,0,0.5)", border: `1px solid ${tripped ? "#991b1b" : "#1f2937"}`,
            borderRadius: 2, padding: 16, marginBottom: 8, cursor: "pointer",
          }} onClick={() => setSelected(selected?.id === policy.id ? null : policy)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ color: "#e5e7eb", fontSize: 13, fontWeight: 600 }}>{policy.name}</div>
                <div style={{ color: "#4b5563", fontSize: 10, marginTop: 2 }}>
                  {policy.source} · {policy.vertical} · {policy._count.runs} runs
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {tripped && (
                  <span style={{ color: "#ef4444", fontSize: 10 }}>⚠ SPEND TRIPPED</span>
                )}
                <span style={{
                  color: STATUS_COLOR[policy.status] ?? "#6b7280",
                  border: `1px solid ${STATUS_COLOR[policy.status] ?? "#374151"}44`,
                  borderRadius: 2, padding: "2px 8px", fontSize: 9,
                }}>{policy.status}</span>
                <button
                  onClick={e => { e.stopPropagation(); toggleStatus(policy); }}
                  style={{
                    background: "none", border: "1px solid #1f2937", borderRadius: 2,
                    color: "#6b7280", padding: "3px 10px", fontSize: 9,
                    fontFamily: "'IBM Plex Mono', monospace", cursor: "pointer",
                  }}
                >
                  {policy.status === "ACTIVE" ? "PAUSE" : "ACTIVATE"}
                </button>
              </div>
            </div>

            {selected?.id === policy.id && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #0d1117" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 12 }}>
                  {[
                    ["Max Leads/Run", policy.maxLeadsPerRun],
                    ["Max Cost/Run", `$${policy.maxCostPerRun}`],
                    ["Daily Cap", `$${policy.dailySpendCap}`],
                    ["Stop Loss", `$${policy.stopLossAmount}`],
                    ["Min Score", policy.minScoreToEmail],
                  ].map(([label, val]) => (
                    <div key={label as string}>
                      <div style={{ fontSize: 9, color: "#374151", letterSpacing: "0.1em", marginBottom: 3 }}>{label}</div>
                      <div style={{ fontSize: 14, color: "#9ca3af", fontWeight: 600 }}>{val}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 9, color: "#374151", marginBottom: 3 }}>DORK TEMPLATE</div>
                  <div style={{ color: "#4b5563", fontSize: 11, fontStyle: "italic" }}>{policy.dorkTemplate}</div>
                </div>
                {policy.cronSchedule && (
                  <div style={{ marginTop: 8 }}>
                    <div style={{ fontSize: 9, color: "#374151", marginBottom: 3 }}>SCHEDULE</div>
                    <div style={{ color: "#4b5563", fontSize: 11 }}>{policy.cronSchedule}</div>
                  </div>
                )}
                {/* Spend controls */}
                <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {policy.spendControls?.map(c => (
                    <div key={c.id} style={{
                      background: c.isTripped ? "#7f1d1d22" : "#0d1117",
                      border: `1px solid ${c.isTripped ? "#991b1b" : "#1f2937"}`,
                      borderRadius: 2, padding: "4px 10px", fontSize: 10,
                      color: c.isTripped ? "#fca5a5" : "#4b5563",
                    }}>
                      {c.type} ${Number(c.spentAmount).toFixed(0)} / ${Number(c.limitAmount).toFixed(0)}
                      {c.isTripped && " ⚠ TRIPPED"}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </Layout>
  );
}
