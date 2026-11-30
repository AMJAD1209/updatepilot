"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  RefreshCw,
  ShieldCheck,
  History,
  Settings,
  RadioTower,
  Lock,
  LogOut,
  BookOpen,
  UserRound,
} from "lucide-react";
import { api, getApiBaseUrl } from "../lib/api";

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export default function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState("");
  const [apiConnected, setApiConnected] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const savedToken = localStorage.getItem("updatepilot_token");
    if (isTokenValid(savedToken)) {
      setToken(savedToken);
      setUserEmail(localStorage.getItem("updatepilot_user") || "");
    } else {
      localStorage.removeItem("updatepilot_token");
      localStorage.removeItem("updatepilot_user");
    }
    setReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    async function checkApi() {
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/v1/health`);
        if (active) setApiConnected(response.ok);
      } catch {
        if (active) setApiConnected(false);
      }
    }

    void checkApi();
    const interval = window.setInterval(checkApi, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  function toggleTheme() {
    const r = document.documentElement;
    r.dataset.theme = r.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("theme", r.dataset.theme);
    } catch {}
  }

  function handleLogout() {
    localStorage.removeItem("updatepilot_token");
    localStorage.removeItem("updatepilot_user");
    setToken(null);
    setUserEmail("");
    setPassword("");
    setError("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (mode === "register" && password.length < 12) {
      setError("Password must be at least 12 characters long.");
      return;
    }
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const data = await api(endpoint, {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      localStorage.setItem("updatepilot_token", data.token);
      localStorage.setItem("updatepilot_user", data.user?.email || email.trim());
      setUserEmail(data.user?.email || email.trim());
      setToken(data.token);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  if (!ready) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
        <div className="loading">Loading UpdatePilot...</div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="auth-shell">
        <style>{`
          .auth-shell{min-height:100vh;display:grid;place-items:center;padding:24px;position:relative;background:var(--bg)}
          .auth-theme-btn{position:absolute;top:20px;right:24px}
          .auth-card{width:min(420px,100%);background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:28px;box-shadow:0 20px 50px rgba(15,23,42,.08)}
          .auth-header{display:flex;align-items:center;gap:12px;margin-bottom:20px}
          .auth-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px;border:1px solid var(--line);border-radius:10px;background:var(--bg);margin-bottom:18px}
          .auth-tab{height:36px;border:0;border-radius:7px;background:transparent;color:var(--muted);font-size:13px;font-weight:700}
          .auth-tab.active{background:var(--panel);color:var(--primary);box-shadow:0 1px 3px rgba(0,0,0,.08)}
        `}</style>
        <button className="icon-btn auth-theme-btn" aria-label="Toggle theme" onClick={toggleTheme}>
          ◐
        </button>
        <div className="auth-card">
          <div className="auth-header">
            <div className="brand-mark">
              <RadioTower size={20} />
            </div>
            <div>
              <h1 style={{ fontSize: 22, margin: 0 }}>UpdatePilot</h1>
              <div className="subtle">Sign in to access the management console</div>
            </div>
          </div>

          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${mode === "login" ? "active" : ""}`}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`auth-tab ${mode === "register" ? "active" : ""}`}
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              Create Account
            </button>
          </div>

          {error && <div className="error auth-error" role="alert">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="auth-email">Email address</label>
              <input
                id="auth-email"
                className="input"
                style={{ width: "100%", minWidth: 0 }}
                type="email"
                required
                autoComplete="email"
                placeholder="admin@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                className="input"
                style={{ width: "100%", minWidth: 0 }}
                type="password"
                required
                minLength={mode === "register" ? 12 : 1}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={mode === "register" ? "Minimum 12 characters" : "Enter your password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {mode === "register" && (
                <span className="subtle" style={{ fontSize: 12 }}>
                  Password must contain at least 12 characters.
                </span>
              )}
            </div>

            <button
              className="btn btn-primary"
              type="submit"
              disabled={loading}
              style={{ width: "100%", marginTop: 6 }}
            >
              <Lock size={16} />
              {loading
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                ? "Sign In"
                : "Create Account"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const nav = [
    ["Overview", "/overview", LayoutDashboard],
    ["Applications", "/applications", Package],
    ["Updates", "/updates", RefreshCw],
    ["Security insights", "/security", ShieldCheck],
    ["History", "/history", History],
    ["Settings & Agent", "/settings", Settings],
  ] as const;
  const displayName = userEmail
    .split("@")[0]
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

  return (
    <div className="shell">
      <style>{`
        .nav a.active{background:var(--primary-soft);color:var(--primary)}
        .nav-section-label{padding:10px 12px 6px;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.1em}
        .sidebar-footer{display:grid;gap:10px;margin-top:auto;padding-top:18px}
        .profile-card,.docs-card{display:flex;align-items:center;gap:10px;padding:11px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);min-width:0}
        .profile-avatar{width:34px;height:34px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--primary-soft);color:var(--primary)}
        .profile-copy,.docs-copy{display:grid;gap:3px;min-width:0;flex:1}
        .profile-copy strong,.docs-copy strong{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .profile-copy span,.docs-copy span{font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .profile-logout{width:30px;height:30px;flex:none;border:0;border-radius:7px;background:transparent;color:var(--muted);display:grid;place-items:center}
        .profile-logout:hover{background:var(--panel);color:var(--danger)}
        .docs-card:hover{border-color:var(--primary);color:var(--primary)}
        .topbar{justify-content:space-between}
        .topbar-title{font-size:15px;font-weight:750;letter-spacing:-.01em}
        .topbar-actions{display:flex;align-items:center;gap:10px}
        .api-status{display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border:1px solid var(--line);border-radius:999px;font-size:12px;font-weight:700;color:var(--muted);white-space:nowrap}
        .api-status-dot{width:7px;height:7px;border-radius:50%;background:var(--muted)}
        .api-status.connected{color:var(--success);border-color:rgba(22,130,93,.25);background:rgba(22,130,93,.06)}
        .api-status.connected .api-status-dot{background:var(--success)}
        .api-status.disconnected{color:var(--danger);border-color:rgba(180,35,24,.25);background:rgba(180,35,24,.06)}
        .api-status.disconnected .api-status-dot{background:var(--danger)}
      `}</style>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <RadioTower size={19} />
          </div>
          <span>UpdatePilot</span>
        </div>
        <nav className="nav">
          <div className="nav-section-label">MANAGEMENT</div>
          {nav.map(([label, href, Icon]) => (
            <Link href={href} key={href} className={pathname === href || (href === "/overview" && pathname === "/") ? "active" : ""}>
              <Icon size={18} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer">
          <a className="docs-card" href={`${getApiBaseUrl()}/docs`} target="_blank" rel="noreferrer">
            <BookOpen size={18} />
            <div className="docs-copy">
              <strong>API Docs</strong>
              <span>Open Swagger</span>
            </div>
            <span aria-hidden="true">→</span>
          </a>
          <div className="profile-card">
            <div className="profile-avatar"><UserRound size={17} /></div>
            <div className="profile-copy">
              <strong>{displayName || userEmail}</strong>
              <span>{userEmail}</span>
            </div>
            <button className="profile-logout" onClick={handleLogout} title="Sign out" aria-label="Sign out">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <span className="topbar-title">Platform Dashboard</span>
          <div className="topbar-actions">
            <span className={`api-status ${apiConnected === null ? "" : apiConnected ? "connected" : "disconnected"}`} role="status">
              <span className="api-status-dot" />
              {apiConnected === null ? "Checking API" : apiConnected ? "API Connected" : "API Disconnected"}
            </span>
            <button className="icon-btn" aria-label="Toggle theme" onClick={toggleTheme}>
              ◐
            </button>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}