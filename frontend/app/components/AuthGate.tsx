"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  History,
  LayoutDashboard,
  LogOut,
  MonitorCog,
  Package,
  RadioTower,
  RefreshCw,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { api } from "../lib/api";

type AuthResponse = {
  token: string;
  user: {
    id: string;
    email: string;
  };
};

const navigation = [
  ["Overview", "/", LayoutDashboard],
  ["Applications", "/applications", Package],
  ["Updates", "/updates", RefreshCw],
  ["Security", "/security", ShieldCheck],
  ["History", "/history", History],
  ["Settings", "/settings", Settings],
  ["Agents", "/agents", MonitorCog],
] as const;

function hasValidExpiration(token: string): boolean {
  try {
    const encodedPayload = token.split(".")[1];
    if (!encodedPayload) return false;

    const base64 = encodedPayload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as { exp?: unknown };

    return typeof claims.exp === "number" && Number.isFinite(claims.exp) && claims.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export default function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [formEmail, setFormEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("updatepilot_token");
    if (!token || !hasValidExpiration(token)) {
      localStorage.removeItem("updatepilot_token");
      localStorage.removeItem("updatepilot_user");
      setAuthenticated(false);
      return;
    }

    setEmail(localStorage.getItem("updatepilot_user") || "");
    setAuthenticated(true);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (mode === "register" && password.length < 12) {
      setError("Password must be at least 12 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const data: AuthResponse = await api(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({ email: formEmail, password }),
      });
      if (!data?.token || !data.user?.email) {
        throw new Error("The authentication response was incomplete.");
      }

      localStorage.setItem("updatepilot_token", data.token);
      localStorage.setItem("updatepilot_user", data.user.email);
      setEmail(data.user.email);
      setAuthenticated(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  function logout() {
    localStorage.removeItem("updatepilot_token");
    localStorage.removeItem("updatepilot_user");
    setEmail("");
    setAuthenticated(false);
  }

  function toggleTheme() {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", root.dataset.theme);
  }

  if (authenticated === null) {
    return (
      <main className="auth-loading" aria-label="Checking authentication">
        <style jsx>{`
          .auth-loading {
            min-height: 100vh;
            display: grid;
            place-items: center;
            background: var(--bg);
          }
        `}</style>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="auth-screen">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-brand">
            <div className="brand-mark"><RadioTower size={19} /></div>
            <span>UpdatePilot</span>
          </div>
          <h1 id="auth-title">Manage your Windows devices</h1>
          <p className="subtle">Sign in to continue to your dashboard.</p>

          <div className="auth-tabs" role="tablist" aria-label="Authentication">
            <button
              className={`auth-tab${mode === "login" ? " active" : ""}`}
              id="sign-in-tab"
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => { setMode("login"); setError(""); }}
            >
              Sign In
            </button>
            <button
              className={`auth-tab${mode === "register" ? " active" : ""}`}
              id="create-account-tab"
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => { setMode("register"); setError(""); }}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={submit}>
            {error && <div className="error" role="alert">{error}</div>}
            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                className="input auth-input"
                type="email"
                autoComplete="email"
                value={formEmail}
                onChange={(event) => setFormEmail(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                className="input auth-input"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                minLength={mode === "register" ? 12 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
            {mode === "register" && <p className="subtle auth-hint">Use at least 12 characters.</p>}
            <button className="btn btn-primary auth-submit" type="submit" disabled={submitting}>
              {submitting ? "Please wait…" : mode === "login" ? "Sign In" : "Create Account"}
            </button>
          </form>
        </section>
        <style jsx>{`
          .auth-screen, .auth-loading {
            min-height: 100vh;
            display: grid;
            place-items: center;
            padding: 24px;
            background: var(--bg);
            color: var(--text);
          }
          .auth-card {
            width: min(440px, 100%);
            padding: 30px;
            background: var(--panel);
            border: 1px solid var(--line);
            border-radius: 14px;
            box-shadow: 0 16px 48px rgba(15, 23, 42, .08);
          }
          .auth-brand {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 24px;
            font-size: 18px;
            font-weight: 800;
          }
          h1 { margin: 0 0 8px; font-size: 24px; letter-spacing: -.03em; }
          .subtle { margin: 0 0 22px; color: var(--muted); font-size: 14px; }
          .auth-tabs {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 4px;
            padding: 4px;
            margin-bottom: 22px;
            border: 1px solid var(--line);
            border-radius: 9px;
            background: var(--bg);
          }
          .auth-tab {
            min-height: 36px;
            border: 0;
            border-radius: 6px;
            background: transparent;
            color: var(--muted);
            font-weight: 700;
          }
          .auth-tab.active { background: var(--panel); color: var(--primary); box-shadow: 0 1px 3px rgba(15, 23, 42, .12); }
          .auth-input { width: 100%; min-width: 0; }
          .auth-hint { margin: -4px 0 14px; font-size: 12px; }
          .auth-submit { width: 100%; }
          .auth-submit:disabled { opacity: .7; cursor: wait; }
          @media (max-width: 480px) { .auth-card { padding: 24px 20px; } }
        `}</style>
      </main>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><RadioTower size={19} /></div>
          <span>UpdatePilot</span>
        </div>
        <nav className="nav" aria-label="Main navigation">
          {navigation.map(([label, href, Icon]) => {
            const active = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
            return (
              <Link href={href} key={href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
                <Icon size={18} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="main">
        <header className="topbar">
          <span className="auth-email">{email}</span>
          <button className="icon-btn" type="button" aria-label="Toggle theme" onClick={toggleTheme}>◐</button>
          <button className="btn" type="button" onClick={logout}><LogOut size={16} />Logout</button>
        </header>
        {children}
      </main>
      <style jsx>{`
        .nav a.active { background: var(--primary-soft); color: var(--primary); }
        .auth-email { max-width: 32vw; flex: 1; overflow: hidden; color: var(--muted); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
      `}</style>
    </div>
  );
}
