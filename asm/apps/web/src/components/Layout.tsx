// apps/web/src/components/Layout.tsx
import { ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";

interface LayoutProps {
  children: ReactNode;
  title?: string;
}

const NAV_ITEMS = [
  { href: "/dashboard",  label: "OVERVIEW",  icon: "◈" },
  { href: "/leads",      label: "LEADS",     icon: "◎" },
  { href: "/runs",       label: "RUNS",      icon: "▶" },
  { href: "/agents",     label: "AGENTS",    icon: "⬡" },
  { href: "/policies",   label: "POLICIES",  icon: "⚙" },
  { href: "/reports",    label: "REPORTS",   icon: "▣" },
  { href: "/spend",      label: "SPEND",     icon: "◆" },
];

export default function Layout({ children, title }: LayoutProps) {
  const router = useRouter();
  const [time, setTime] = useState("");
  const [systemStatus, setSystemStatus] = useState<"nominal" | "degraded" | "loading">("loading");

  useEffect(() => {
    const tick = () => setTime(new Date().toLocaleTimeString("en-US", { hour12: false }));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    fetch("/api/health")
      .then(r => setSystemStatus(r.ok ? "nominal" : "degraded"))
      .catch(() => setSystemStatus("degraded"));
  }, []);

  function handleLogout() {
    localStorage.removeItem("asm_token");
    document.cookie = "asm_token=; Max-Age=0; path=/";
    router.push("/");
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#030712", fontFamily: "'IBM Plex Mono', monospace" }}>
      {/* Sidebar */}
      <div style={{
        width: 200, background: "#000", borderRight: "1px solid #111827",
        display: "flex", flexDirection: "column", flexShrink: 0, position: "fixed",
        top: 0, bottom: 0, left: 0, zIndex: 50,
      }}>
        {/* Logo */}
        <div style={{ padding: "20px 16px", borderBottom: "1px solid #111827" }}>
          <div style={{
            fontSize: 10, letterSpacing: "0.25em", color: "#22c55e",
            textShadow: "0 0 8px rgba(34,197,94,0.4)", fontWeight: 700,
          }}>◈ ASM</div>
          <div style={{ fontSize: 9, color: "#374151", letterSpacing: "0.12em", marginTop: 3 }}>
            REVENUE ENGINE
          </div>
        </div>

        {/* Nav */}
        <nav style={{ flex: 1, padding: "12px 0" }}>
          {NAV_ITEMS.map(item => {
            const active = router.pathname === item.href || router.pathname.startsWith(item.href + "/");
            return (
              <Link key={item.href} href={item.href} style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "9px 16px",
                color: active ? "#22c55e" : "#4b5563",
                textDecoration: "none", fontSize: 10,
                letterSpacing: "0.15em",
                background: active ? "rgba(34,197,94,0.06)" : "transparent",
                borderLeft: active ? "2px solid #22c55e" : "2px solid transparent",
                transition: "all 0.12s",
              }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.color = "#9ca3af"; }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.color = "#4b5563"; }}
              >
                <span style={{ fontSize: 12 }}>{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div style={{ padding: "12px 16px", borderTop: "1px solid #111827" }}>
          <div style={{ fontSize: 9, color: "#374151", marginBottom: 8 }}>
            <span style={{ color: systemStatus === "nominal" ? "#22c55e" : "#ef4444", marginRight: 4 }}>●</span>
            {systemStatus === "loading" ? "CHECKING..." : systemStatus.toUpperCase()}
          </div>
          <div style={{ fontSize: 9, color: "#374151", marginBottom: 12 }}>{time} CDT</div>
          <button onClick={handleLogout} style={{
            background: "none", border: "1px solid #1f2937",
            color: "#374151", padding: "5px 10px",
            borderRadius: 2, cursor: "pointer", fontSize: 9,
            fontFamily: "'IBM Plex Mono', monospace", letterSpacing: "0.12em",
            width: "100%",
          }}
            onMouseEnter={e => { e.currentTarget.style.color = "#6b7280"; e.currentTarget.style.borderColor = "#374151"; }}
            onMouseLeave={e => { e.currentTarget.style.color = "#374151"; e.currentTarget.style.borderColor = "#1f2937"; }}
          >
            ⏻ LOGOUT
          </button>
        </div>
      </div>

      {/* Main content */}
      <div style={{ marginLeft: 200, flex: 1, minHeight: "100vh" }}>
        {/* Top bar */}
        {title && (
          <div style={{
            padding: "0 24px", height: 44,
            borderBottom: "1px solid #111827",
            display: "flex", alignItems: "center",
            background: "rgba(0,0,0,0.4)",
          }}>
            <span style={{ fontSize: 10, color: "#6b7280", letterSpacing: "0.2em", textTransform: "uppercase" }}>
              {title}
            </span>
          </div>
        )}
        <div style={{ padding: "20px 24px" }}>
          {children}
        </div>
      </div>
    </div>
  );
}
