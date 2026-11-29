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
  MonitorCog,
  RadioTower,
  Lock,
  LogOut,
} from "lucide-react";
import { api } from "../lib/api";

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
      setError(err instanceof Error ? err.message : "Authentication failed");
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

          {error && <div className="error">{error}</div>}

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
    ["Overview", "/", LayoutDashboard],
    ["Applications", "/applications", Package],
    ["Updates", "/updates", RefreshCw],
    ["Security", "/security", ShieldCheck],
    ["History", "/history", History],
    ["Settings", "/settings", Settings],
    ["Agents", "/agents", MonitorCog],
  ] as const;

  return (
    <div className="shell">
      <style>{`
        .nav a.active{background:var(--primary-soft);color:var(--primary)}
        .user-pill{font-size:13px;font-weight:600;color:var(--muted);background:var(--bg);border:1px solid var(--line);padding:6px 12px;border-radius:999px}
      `}</style>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <RadioTower size={19} />
          </div>
          <span>UpdatePilot</span>
        </div>
        <nav className="nav">
          {nav.map(([label, href, Icon]) => (
            <Link href={href} key={href} className={pathname === href ? "active" : ""}>
              <Icon size={18} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      </aside>
      <main className="main">
        <header className="topbar">
          {userEmail && <span className="user-pill">{userEmail}</span>}
          <button className="icon-btn" aria-label="Toggle theme" onClick={toggleTheme}>
            ◐
          </button>
          <button className="btn" onClick={handleLogout} title="Sign out">
            <LogOut size={16} />
            <span>Logout</span>
          </button>
        </header>
        {children}
      </main>
    </div>
  );
}