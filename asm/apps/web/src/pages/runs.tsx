// apps/web/src/pages/runs.tsx
import { useState, useEffect, useCallback } from "react";
import Layout from "@/components/Layout";
import { apiGet, apiPost, apiDelete } from "@/lib/api-client";
import { timeAgo } from "@asm/shared";

interface Policy { id: string; name: string; vertical: string; source: string; }
interface Run {
  id: string;
  status: string;
  triggeredBy: string;
  startedAt?: string;
  completedAt?: string;
  leadsDiscovered: number;
  leadsVerified: number;
  emailsSent: number;
  retryCount: number;
  totalCost: number;
  totalRevenue: number;
  errorSummary?: string;
  createdAt: string;
  policy: { name: string; source: string; vertical: string };
  agent?: { name: string; lifecycle: string };
  _count: { leads: number; tasks: number; workerJobs: number };
}

const STATUS_COLORS: Record<string, string> = {
  PENDING:   "#6b7280",
  RUNNING:   "#1d4ed8",
  COMPLETED: "#22c55e",
  FAILED:    "#ef4444",
  CANCELLED: "#374151",
};

export default function RunsPage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const [runsRes, policiesRes] = await Promise.all([
      apiGet<{ data: Run[] }>("/api/runs?limit=50"),
      apiGet<Policy[]>("/api/policies"),
    ]);
    if (runsRes.data) setRuns(runsRes.data.data);
    if (policiesRes.data) {
      setPolicies(policiesRes.data);
      if (!selectedPolicy && policiesRes.data.length > 0) {
        setSelectedPolicy(policiesRes.data[0].id);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh every 10s when a run is active
  useEffect(() => {
    const hasActive = runs.some(r => r.status === "RUNNING" || r.status === "PENDING");
    if (!hasActive) return;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [runs, load]);

  async function triggerRun() {
    if (!selectedPolicy) return;
    setTriggering(true);
    setError("");
    setSuccess("");
    const { data, error } = await apiPost("/api/runs", { policyId: selectedPolicy });
    if (error) {
      setError(error);
    } else {
      setSuccess("Run triggered successfully");
      await load();
    }
    setTriggering(false);
  }

  async function cancelRun(id: string) {
    await apiDelete(`/api/runs/${id}`);
    await load();
  }

  function duration(run: Run) {
    if (!run.startedAt) return "—";
    const end = run.completedAt ? new Date(run.completedAt) : new Date();
    const ms = end.getTime() - new Date(run.startedAt).getTime();
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s`;
    return `${Math.floor(s / 60)}m ${s % 60}s`;
  }

  return (
    <Layout title="Runs">
      <style>{`@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap'); * { box-sizing: border-box; } select option { background: #0d1117; }`}</style>

      {/* Trigger panel */}
      <div style={{
        background: "rgba(0,0,0,0.5)", border: "1px solid #1f2937",
        borderRadius: 2, padding: 16, marginBottom: 16,
        display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap",
      }}>
        <div>
          <div style={{ fontSize: 9, color: "#4b5563", letterSpacing: "0.12em", marginBottom: 4 }}>POLICY</div>
          <select
            value={selectedPolicy}
            onChange={e => setSelectedPolicy(e.target.value)}
            style={{
              background: "#0d1117", border: "1px solid #1f2937", borderRadius: 2,
              color: "#9ca3af", padding: "8px 12px", fontSize: 11,
              fontFamily: "'IBM Plex Mono', monospace", minWidth: 260,
            }}
          >
            {policies.map(p => (
              <option key={p.id} value={p.id}>{p.name} [{p.source}]</option>
            ))}
          </select>
        </div>
        <button
          onClick={triggerRun}
          disabled={triggering || !selectedPolicy}
          style={{
            background: triggering ? "#166534" : "#14532d",
            border: "1px solid #166534", borderRadius: 2,
            color: "#22c55e", padding: "8px 20px",
            fontFamily: "'IBM Plex Mono', monospace", fontSize: 10,
            letterSpacing: "0.15em", cursor: triggering ? "not-allowed" : "pointer",
          }}
        >
          {triggering ? "DISPATCHING..." : "▶ TRIGGER RUN"}
        </button>
        {error && <span style={{ color: "#ef4444", fontSize: 11 }}>⚠ {error}</span>}
        {success && <span style={{ color: "#22c55e", fontSize: 11 }}>✓ {success}</span>}
      </div>

      {/* Runs table */}
      <div style={{ background: "rgba(0,0,0,0.5)", border: "1px solid #111827", borderRadius: 2 }}>
        <div style={{
          display: "grid",
          gridTemplateColumns: "1fr 90px 70px 70px 70px 70px 80px 80px 80px",
          gap: 8, padding: "8px 12px",
          fontSize: 9, color: "#374151", letterSpacing: "0.12em",
          textTransform: "uppercase", borderBottom: "1px solid #0d1117",
        }}>
          <div>Policy</div><div>Status</div><div>Leads</div>
          <div>Verified</div><div>Emails</div><div>Retries</div>
          <div>Duration</div><div>Triggered</div><div>Action</div>
        </div>

        {loading ? (
          <div style={{ padding: 24, textAlign: "center", color: "#374151", fontSize: 11 }}>LOADING...</div>
        ) : runs.length === 0 ? (
          <div style={{ padding: 24, textAlign: "center", color: "#374151", fontSize: 11 }}>NO RUNS YET — TRIGGER ONE ABOVE</div>
        ) : runs.map(run => {
          const sc = STATUS_COLORS[run.status] ?? "#6b7280";
          const isActive = run.status === "RUNNING" || run.status === "PENDING";
          return (
            <div key={run.id} style={{
              display: "grid",
              gridTemplateColumns: "1fr 90px 70px 70px 70px 70px 80px 80px 80px",
              gap: 8, padding: "9px 12px",
              borderBottom: "1px solid #0d1117", fontSize: 11,
              alignItems: "center",
            }}>
              <div>
                <div style={{ color: "#d1d5db" }}>{run.policy.name}</div>
                <div style={{ color: "#374151", fontSize: 9 }}>{run.policy.source} · {run.triggeredBy}</div>
              </div>
              <div>
                <span style={{
                  color: sc, border: `1px solid ${sc}44`,
                  background: `${sc}11`, borderRadius: 2,
                  padding: "2px 6px", fontSize: 9,
                }}>
                  {isActive && "● "}{run.status}
                </span>
              </div>
              <div style={{ color: "#9ca3af" }}>{run.leadsDiscovered}</div>
              <div style={{ color: "#9ca3af" }}>{run.leadsVerified}</div>
              <div style={{ color: "#9ca3af" }}>{run.emailsSent}</div>
              <div style={{ color: run.retryCount > 0 ? "#f59e0b" : "#4b5563" }}>{run.retryCount}</div>
              <div style={{ color: "#4b5563" }}>{duration(run)}</div>
              <div style={{ color: "#374151", fontSize: 10 }}>{timeAgo(run.createdAt)}</div>
              <div>
                {isActive && (
                  <button
                    onClick={() => cancelRun(run.id)}
                    style={{
                      background: "none", border: "1px solid #991b1b",
                      color: "#ef4444", borderRadius: 2, padding: "3px 8px",
                      fontSize: 9, cursor: "pointer",
                      fontFamily: "'IBM Plex Mono', monospace",
                    }}
                  >CANCEL</button>
                )}
                {run.errorSummary && (
                  <span title={run.errorSummary} style={{ color: "#ef4444", fontSize: 10, cursor: "help" }}>⚠</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Layout>
  );
}
