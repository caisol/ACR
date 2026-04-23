// apps/web/src/pages/spend.tsx
import { useState, useEffect, useCallback } from "react";
import Layout from "@/components/Layout";
import { apiGet, apiPost } from "@/lib/api-client";

interface SpendControl {
  id: string;
  type: string;
  limitAmount: number;
  spentAmount: number;
  isTripped: boolean;
  trippedAt?: string;
  resetAt?: string;
  period?: string;
  policy?: { name: string; vertical: string; source: string };
}

export default function SpendPage() {
  const [controls, setControls] = useState<SpendControl[]>([]);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await apiGet<SpendControl[]>("/api/spend");
    if (data) setControls(data);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function reset(controlId: string) {
    setResetting(controlId);
    await apiPost("/api/spend", { controlId });
    await load();
    setResetting(null);
  }

  const tripped = controls.filter(c => c.isTripped);
  const active  = controls.filter(c => !c.isTripped);

  function pct(c: SpendControl) {
    const limit = Number(c.limitAmount);
    return limit > 0 ? Math.min(100, (Number(c.spentAmount) / limit) * 100) : 0;
  }

  const Bar = ({ control }: { control: SpendControl }) => {
    const p = pct(control);
    const color = control.isTripped ? "#ef4444" : p > 80 ? "#f59e0b" : "#22c55e";
    return (
      <div style={{ marginTop: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginBottom: 4 }}>
          <span style={{ color: "#6b7280" }}>
            ${Number(control.spentAmount).toFixed(2)} / ${Number(control.limitAmount).toFixed(2)}
          </span>
          <span style={{ color }}>{p.toFixed(0)}%</span>
        </div>
        <div style={{ background: "#0d1117", borderRadius: 1, height: 4 }}>
          <div style={{ background: color, width: `${p}%`, height: "100%", borderRadius: 1, transition: "width 0.3s" }} />
        </div>
      </div>
    );
  };

  return (
    <Layout title="Spend Control">
      <style>{`@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap'); * { box-sizing: border-box; }`}</style>

      {/* Summary */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 20 }}>
        <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "12px 16px" }}>
          <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", marginBottom: 6 }}>TOTAL CONTROLS</div>
          <div style={{ fontSize: 28, color: "#e5e7eb", fontWeight: 700 }}>{controls.length}</div>
        </div>
        <div style={{ background: "rgba(0,0,0,0.5)", border: `1px solid ${tripped.length > 0 ? "#991b1b" : "#111827"}`, borderRadius: 2, padding: "12px 16px" }}>
          <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", marginBottom: 6 }}>TRIPPED</div>
          <div style={{ fontSize: 28, color: tripped.length > 0 ? "#ef4444" : "#374151", fontWeight: 700 }}>{tripped.length}</div>
        </div>
        <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2, padding: "12px 16px" }}>
          <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", marginBottom: 6 }}>TOTAL SPENT TODAY</div>
          <div style={{ fontSize: 24, color: "#9ca3af", fontWeight: 700 }}>
            ${controls.filter(c => c.period === "daily").reduce((s, c) => s + Number(c.spentAmount), 0).toFixed(2)}
          </div>
        </div>
      </div>

      {/* Tripped alerts */}
      {tripped.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 10, color: "#ef4444", letterSpacing: "0.15em", marginBottom: 8 }}>
            ⚠ TRIPPED CONTROLS — NEW RUNS BLOCKED
          </div>
          {tripped.map(c => (
            <div key={c.id} style={{
              background: "#7f1d1d22", border: "1px solid #991b1b",
              borderRadius: 2, padding: 16, marginBottom: 8,
              display: "flex", justifyContent: "space-between", alignItems: "center",
            }}>
              <div>
                <div style={{ color: "#fca5a5", fontWeight: 600, fontSize: 13 }}>
                  {c.type} {c.policy ? `— ${c.policy.name}` : ""}
                </div>
                <div style={{ color: "#6b7280", fontSize: 11, marginTop: 2 }}>
                  Limit: ${Number(c.limitAmount).toFixed(2)} · Spent: ${Number(c.spentAmount).toFixed(2)}
                  {c.trippedAt && ` · Tripped: ${new Date(c.trippedAt).toLocaleString()}`}
                </div>
              </div>
              <button
                onClick={() => reset(c.id)}
                disabled={resetting === c.id}
                style={{
                  background: "#14532d", border: "1px solid #166534",
                  borderRadius: 2, color: "#22c55e", padding: "7px 16px",
                  fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
                  letterSpacing: "0.1em", cursor: resetting === c.id ? "not-allowed" : "pointer",
                }}
              >
                {resetting === c.id ? "RESETTING..." : "↺ RESET"}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* All controls grid */}
      <div style={{ fontSize: 10, color: "#4b5563", letterSpacing: "0.15em", marginBottom: 8 }}>ALL CONTROLS</div>
      {loading ? (
        <div style={{ color: "#374151", fontSize: 11 }}>LOADING...</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}>
          {active.map(c => (
            <div key={c.id} style={{
              background: "rgba(0,0,0,0.5)", border: "1px solid #1f2937",
              borderRadius: 2, padding: 14,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <div>
                  <div style={{ color: "#9ca3af", fontSize: 12, fontWeight: 600 }}>{c.type}</div>
                  {c.policy && (
                    <div style={{ color: "#374151", fontSize: 10, marginTop: 2 }}>
                      {c.policy.name} · {c.policy.source}
                    </div>
                  )}
                </div>
                {c.period && (
                  <span style={{
                    fontSize: 9, color: "#4b5563", border: "1px solid #1f2937",
                    borderRadius: 2, padding: "2px 6px",
                  }}>{c.period}</span>
                )}
              </div>
              <Bar control={c} />
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 24, padding: 16, background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2, fontSize: 10, color: "#374151" }}>
        ◆ HARD RULE: No system action may increase spend beyond active limits.
        Tripped controls must be manually reset by an ADMIN. All resets are logged.
      </div>
    </Layout>
  );
}
