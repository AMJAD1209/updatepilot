"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, RefreshCw, Search, XCircle } from "lucide-react";
import { api } from "../lib/api";
import { AppIcon } from "../../components/AppIcon";

type UpdateRow = { id: string; displayName: string; packageId?: string; installedVersion?: string; availableVersion?: string; source?: string };
type QueueState = { state: string; error?: string; jobId?: string };
type UpdateMetrics = { available?: number; queued?: number; running?: number; completed?: number; failed?: number };
const activeStates = ["queued", "awaiting_agent", "running"];

function stateLabel(state: string) {
  if (state === "awaiting_agent") return "Waiting for agent";
  if (state === "completed") return "Updated";
  if (state === "failed") return "Failed";
  return state.charAt(0).toUpperCase() + state.slice(1);
}

export default function UpdatesPage() {
  const [rows, setRows] = useState<UpdateRow[]>([]);
  const [queues, setQueues] = useState<Record<string, QueueState>>({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loadingId, setLoadingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<UpdateMetrics | null>(null);
  const [successRate, setSuccessRate] = useState<number | null>(null);

  async function load() {
    setError("");
    try {
      const [available, overview, history] = await Promise.all([
        api("/updates"),
        api("/overview").catch(() => null),
        api("/history").catch(() => []),
      ]);
      setRows(available);
      setMetrics(overview?.updates ?? null);
      const finishedUpdates = history.filter((job: { kind: string; state: string }) =>
        ["update", "upgrade"].includes(job.kind) && ["completed", "failed"].includes(job.state)
      );
      setSuccessRate(finishedUpdates.length
        ? Math.round(finishedUpdates.filter((job: { state: string }) => job.state === "completed").length / finishedUpdates.length * 100)
        : null);
    }
    catch (cause: any) { setError(cause.message || "Could not load available updates."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const active = Object.entries(queues).filter(([, queue]) => queue.jobId && activeStates.includes(queue.state));
    if (!active.length) return;
    const timer = window.setInterval(async () => {
      const updates = await Promise.all(active.map(async ([applicationId, queue]) => {
        try {
          const latest = await api(`/jobs/${queue.jobId}`);
          return [applicationId, { ...queue, state: latest.state }] as const;
        } catch { return [applicationId, queue] as const; }
      }));
      setQueues((current) => ({ ...current, ...Object.fromEntries(updates) }));
      if (updates.some(([, queue]) => queue.state === "completed")) void load();
    }, 2200);
    return () => window.clearInterval(timer);
  }, [queues]);

  const filtered = useMemo(() => rows.filter((row) => `${row.displayName} ${row.packageId ?? ""} ${row.source ?? ""}`.toLowerCase().includes(search.toLowerCase())), [rows, search]);
  const localQueue = Object.values(queues);
  const queueCount = metrics?.queued ?? localQueue.filter((queue) => ["queued", "awaiting_agent"].includes(queue.state)).length;
  const runningCount = metrics?.running ?? localQueue.filter((queue) => queue.state === "running").length;
  const completedCount = metrics?.completed ?? localQueue.filter((queue) => queue.state === "completed").length;
  const failedCount = metrics?.failed ?? localQueue.filter((queue) => queue.state === "failed").length;

  async function queueUpgrade(row: UpdateRow) {
    setError("");
    setMessage("");
    setLoadingId(row.id);
    setQueues((current) => ({ ...current, [row.id]: { state: "submitting" } }));
    try {
      const job = await api("/updates/upgrade", { method: "POST", body: JSON.stringify({ applicationId: row.id }) });
      setQueues((current) => ({ ...current, [row.id]: { state: job.state || "queued", jobId: job.id } }));
      setMessage(`${row.displayName} was added to the update queue.`);
    } catch (cause: any) {
      setQueues((current) => ({ ...current, [row.id]: { state: "failed", error: cause.message } }));
      setError(cause.message || `Could not queue ${row.displayName}.`);
    } finally { setLoadingId(""); }
  }

  return <div className="content">
    <div className="page-head"><div><h1>Updates</h1><div className="subtle">Review available package updates and track agent progress.</div></div><button className="btn" onClick={() => void load()}><RefreshCw size={16}/> Refresh</button></div>
    {error && <div className="error" role="alert">{error}</div>}
    {message && <div className="status-message" role="status"><CheckCircle2 size={17}/>{message}<button className="icon-btn" aria-label="Dismiss message" onClick={() => setMessage("")}><XCircle size={15}/></button></div>}
    <div className="app-summary update-summary">
      <div className="app-stat"><span className="app-stat-icon app-stat-warning"><RefreshCw size={17}/></span><div><span className="app-stat-label">Total Updates</span><strong>{metrics?.available ?? rows.length}</strong></div></div>
      <div className="app-stat"><span className="app-stat-icon"><Search size={17}/></span><div><span className="app-stat-label">Elevation Required</span><strong className="kpi-unavailable">Not reported</strong></div></div>
      <div className="app-stat"><span className="app-stat-icon app-stat-success"><CheckCircle2 size={17}/></span><div><span className="app-stat-label">Success Rate</span><strong>{successRate === null ? "—" : `${successRate}%`}</strong></div></div>
    </div>
    <div className="update-queue-summary"><strong>Update job activity</strong><span>Queued {queueCount} · Running {runningCount} · Completed {completedCount} · Failed {failedCount}</span></div>
    <div className="toolbar app-toolbar"><div className="app-search"><Search size={16}/><input className="input" aria-label="Search updates" placeholder="Search application, package, or source" value={search} onChange={(event) => setSearch(event.target.value)}/></div><span className="subtle">{filtered.length} of {rows.length} updates</span></div>
    <div className="card table-wrap app-table"><table><thead><tr><th>Application</th><th>Source</th><th>Installed</th><th>Available</th><th>Device action</th></tr></thead><tbody>{filtered.map((row) => { const queue = queues[row.id]; return <tr key={row.id}><td><div className="app-name-cell"><AppIcon name={row.displayName} packageId={row.packageId}/><div><strong>{row.displayName}</strong><span>{row.packageId || "Verified package"}</span></div></div></td><td>{row.source || "Unknown"}</td><td>{row.installedVersion || "Unknown"}</td><td><span className="badge badge-success">{row.availableVersion || "Available"}</span></td><td className="update-action-cell">{queue ? <div className="update-progress"><span className={`badge ${queue.state === "completed" ? "badge-success" : queue.state === "failed" ? "badge-danger" : "badge-muted"}`}>{stateLabel(queue.state)}</span>{activeStates.includes(queue.state) && <span className="update-progress-track"><i/></span>}{queue.error && <small className="update-error">{queue.error}</small>}</div> : <button className="btn btn-primary" disabled={loadingId === row.id} onClick={() => void queueUpgrade(row)}>{loadingId === row.id ? "Queueing…" : "Update"}</button>}</td></tr>; })}</tbody></table>{!filtered.length && !loading && <div className="empty">{rows.length ? "No updates match your search." : "No supported updates are currently available."}</div>}{loading && <div className="loading">Loading available updates…</div>}</div>
  </div>;
}
