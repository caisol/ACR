// apps/web/src/pages/index.tsx
import { useState, FormEvent } from "react";
import { useRouter } from "next/router";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }
      localStorage.setItem("asm_token", data.token);
      router.push("/dashboard");
    } catch {
      setError("Network error — is the server running?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      minHeight: "100vh", background: "#030712",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "'IBM Plex Mono', monospace",
    }}>
      {/* Grid background */}
      <div style={{
        position: "fixed", inset: 0, pointerEvents: "none",
        backgroundImage: "linear-gradient(rgba(34,197,94,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(34,197,94,0.03) 1px, transparent 1px)",
        backgroundSize: "40px 40px",
      }} />

      <div style={{ width: 380, position: "relative", zIndex: 1 }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{
            fontSize: 10, letterSpacing: "0.4em", color: "#22c55e",
            textTransform: "uppercase", marginBottom: 8,
            textShadow: "0 0 20px rgba(34,197,94,0.4)",
          }}>
            ◈ AUTONOMOUS SALES MACHINE
          </div>
          <div style={{ fontSize: 11, color: "#374151", letterSpacing: "0.15em" }}>
            REVENUE ENGINE v1.0 // SECURE ACCESS
          </div>
        </div>

        {/* Form */}
        <div style={{
          background: "rgba(0,0,0,0.7)",
          border: "1px solid #1f2937",
          borderRadius: 3,
          padding: "32px",
        }}>
          <div style={{ fontSize: 11, color: "#6b7280", letterSpacing: "0.15em", marginBottom: 24 }}>
            OPERATOR LOGIN
          </div>

          {error && (
            <div style={{
              background: "#7f1d1d22", border: "1px solid #991b1b",
              borderRadius: 2, padding: "8px 12px",
              color: "#fca5a5", fontSize: 11, marginBottom: 16,
            }}>
              ⚠ {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 6 }}>
                EMAIL ADDRESS
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
                autoComplete="email"
                style={{
                  width: "100%", background: "#0d1117",
                  border: "1px solid #1f2937", borderRadius: 2,
                  padding: "10px 12px", color: "#e5e7eb",
                  fontFamily: "'IBM Plex Mono', monospace", fontSize: 13,
                  outline: "none", boxSizing: "border-box",
                }}
                onFocus={e => (e.currentTarget.style.borderColor = "#22c55e")}
                onBlur={e => (e.currentTarget.style.borderColor = "#1f2937")}
              />
            </div>

            <div style={{ marginBottom: 24 }}>
              <label style={{ display: "block", fontSize: 9, color: "#4b5563", letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: 6 }}>
                PASSWORD
              </label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                style={{
                  width: "100%", background: "#0d1117",
                  border: "1px solid #1f2937", borderRadius: 2,
                  padding: "10px 12px", color: "#e5e7eb",
                  fontFamily: "'IBM Plex Mono', monospace", fontSize: 13,
                  outline: "none", boxSizing: "border-box",
                }}
                onFocus={e => (e.currentTarget.style.borderColor = "#22c55e")}
                onBlur={e => (e.currentTarget.style.borderColor = "#1f2937")}
              />
            </div>

            <button onClick={() => window.location.href='/dashboard'}
              type="submit"
              disabled={loading}
              style={{
                width: "100%", background: loading ? "#166534" : "#14532d",
                border: "1px solid #166534", borderRadius: 2,
                padding: "11px", color: "#22c55e",
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 11, letterSpacing: "0.2em",
                cursor: loading ? "not-allowed" : "pointer",
                textTransform: "uppercase", transition: "background 0.15s",
              }}
              onMouseEnter={e => { if (!loading) e.currentTarget.style.background = "#166534"; }}
              onMouseLeave={e => { if (!loading) e.currentTarget.style.background = "#14532d"; }}
            >
              {loading ? "AUTHENTICATING..." : "► ENTER SYSTEM"}
            </button>
          </form>
        </div>

        <div style={{ textAlign: "center", marginTop: 20, fontSize: 10, color: "#1f2937" }}>
          All access logged. Unauthorized use prohibited.
        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap');
        * { box-sizing: border-box; }
        input::placeholder { color: #374151; }
      `}</style>
    </div>
  );
}
