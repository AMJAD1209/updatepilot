"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, ArrowRight, CheckCircle2, Database, Monitor, Package, Play, RefreshCw, ScanSearch, ShieldCheck } from "lucide-react";
import { api } from "../lib/api";

type Device = { id: string; name: string; status: string; agentVersion?: string; lastSeenAt?: string };
type Scan = { id: string; kind: string; state: string; createdAt: string; deviceId?: string };
type Overview = {
  api?: { version?: string; uptimeSeconds?: number };
  database?: { status?: string };
  applications: { total: number; updatesAvailable: number; upToDate: number; unmatched?: number };
  devices: { total: number; online: number; offline: number; pending?: number; revoked?: number };
  recentActivity?: Array<{ id: string; eventType: string; createdAt: string; target?: string; metadata?: unknown }>;
};

function formatUptime(seconds = 0) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days ? `${days}d` : "", hours ? `${hours}h` : "", `${minutes}m`].filter(Boolean).join(" ");
}

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [lastScan, setLastScan] = useState<Scan | null>(null);
  const [error, setError] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const [scanLoading, setScanLoading] = useState(false);

  async function load() {
    setError("");
    try {
      const [overview, connectedDevices, history] = await Promise.all([api("/overview"), api("/devices"), api("/history")]);
      setData(overview);
      setDevices(connectedDevices);
      setLastScan(history.filter((job: Scan) => job.kind === "scan").sort((a: Scan, b: Scan) => b.createdAt.localeCompare(a.createdAt))[0] ?? null);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Could not load dashboard.");
    }
  }

  useEffect(() => { void load(); }, []);

  const healthPercent = useMemo(() => data?.applications.total ? Math.round((data.applications.upToDate / data.applications.total) * 100) : 0, [data]);
  const device = devices.find((item) => item.status === "online") ?? devices.find((item) => item.status !== "revoked");
  const counts = data?.applications;
  const total = counts?.total ?? 0;
  const upToDatePercent = total ? (counts?.upToDate ?? 0) / total * 100 : 0;
  const updatesPercent = total ? (counts?.updatesAvailable ?? 0) / total * 100 : 0;
  const unmatchedPercent = total ? (counts?.unmatched ?? 0) / total * 100 : 0;
  const updatesStop = upToDatePercent + updatesPercent;
  const unmatchedStop = updatesStop + unmatchedPercent;

  async function runFullScan() {
    if (!device) return;
    setScanLoading(true);
    setScanMessage("");
    try {
      const scan = await api(`/devices/${device.id}/scans`, { method: "POST" });
      setLastScan(scan);
      setScanMessage(`Full scan queued for ${device.name}.`);
    } catch (cause: any) {
      setError(cause.message || "Could not queue a full scan.");
    } finally { setScanLoading(false); }
  }

  return <div className="content">
    <div className="page-head">
      <div><h1>Overview</h1><div className="subtle">Your software estate, device health, and update readiness.</div></div>
      <Link className="btn btn-primary" href="/applications"><ScanSearch size={16}/> Scan inventory</Link>
    </div>
    {error && <div className="error">{error}</div>}
    {scanMessage && <div className="status-message" role="status">{scanMessage}</div>}
    {!data && !error ? <div className="loading">Loading dashboard...</div> : data && <>
      <section className="health-strip" aria-label="System health">
        <div><span className="health-indicator online" /><div><strong>API Service</strong><small>Production · v{data.api?.version || "—"}</small></div></div>
        <div><Activity size={19}/><div><strong>API Uptime</strong><small>{formatUptime(data.api?.uptimeSeconds)}</small></div></div>
        <div><Database size={19}/><div><strong>PostgreSQL</strong><small>{data.database?.status === "connected" ? "Connected" : data.database?.status === "memory-fallback" ? "Memory fallback" : data.database?.status || "Status unavailable"}</small></div></div>
      </section>

      <div className="grid overview-kpis">
        {[
          ["Total Applications", data.applications.total, Package, "Across connected devices"],
          ["Updates Available", data.applications.updatesAvailable, RefreshCw, "Ready for review"],
          ["Up to date", data.applications.upToDate, CheckCircle2, "Verified applications"],
          ["Connected devices", data.devices.online, Monitor, `${data.devices.total} paired in total`],
          ["Last scan", lastScan ? new Date(lastScan.createdAt).toLocaleString() : "Never", ScanSearch, lastScan ? `Status: ${lastScan.state}` : "No inventory scan recorded"],
        ].map(([label, value, Icon, note]: any) => <div className="card overview-kpi" key={label}>
          <div className="metric"><div><div className="metric-label">{label}</div><div className={`metric-value${label === "Last scan" ? " metric-value-small" : ""}`}>{value}</div></div><div className="metric-icon"><Icon size={20}/></div></div><div className="overview-kpi-note">{note}</div>
        </div>)}
      </div>

      <div className="overview-panels">
        <section className="card overview-health-card">
          <div className="overview-card-heading"><div><h2>Application Update Health</h2><p className="subtle">Update readiness across installed applications</p></div><Link href="/applications" className="text-link">View inventory <ArrowRight size={14}/></Link></div>
          <div className="health-chart-area">
            <div className="health-ring" style={{ background: `conic-gradient(var(--success) 0 ${upToDatePercent}%, var(--warning) ${upToDatePercent}% ${updatesStop}%, var(--muted) ${updatesStop}% ${unmatchedStop}%, var(--primary-soft) ${unmatchedStop}% 100%)` }}><div><strong>{healthPercent}%</strong><span>up to date</span></div></div>
            <div className="health-legend">
              <div><i className="legend-dot success"/><span>Up to date</span><strong>{data.applications.upToDate}</strong></div>
              <div><i className="legend-dot warning"/><span>Updates available</span><strong>{data.applications.updatesAvailable}</strong></div>
              <div><i className="legend-dot muted"/><span>Unmatched</span><strong>{data.applications.unmatched ?? "Not reported"}</strong></div>
            </div>
          </div>
          <div className="health-bar"><span style={{ width: `${healthPercent}%` }}/></div>
        </section>
        <section className="card connected-device-card">
          <div className="overview-card-heading"><div><h2>Connected device</h2><p className="subtle">Most recently available agent</p></div><Monitor size={19} className="subtle"/></div>
          {device ? <div className="device-feature"><div className="device-avatar"><Monitor size={22}/></div><div><strong>{device.name}</strong><span className="subtle">{device.agentVersion ? `Agent v${device.agentVersion}` : "Agent version unavailable"}</span><span className={`badge ${device.status === "online" ? "badge-success" : "badge-muted"}`}>{device.status}</span></div></div> : <div className="empty device-empty">Pair an agent to start managing devices.</div>}
          {device ? <div className="connected-device-actions"><button className="btn btn-primary" disabled={scanLoading} onClick={() => void runFullScan()}><ScanSearch size={16}/>{scanLoading ? "Queueing scan…" : "Run Full Scan"}</button><Link className="btn" href="/settings">Manage Devices <ArrowRight size={15}/></Link></div> : <Link className="btn" href="/settings">Connect a device <ArrowRight size={15}/></Link>}
        </section>
      </div>
      <div className="overview-panels overview-bottom-panels">
        <section className="card"><div className="overview-card-heading"><div><h2>Recent Platform Activity</h2><p className="subtle">Latest scans and update actions</p></div><Link className="text-link" href="/history">View history <ArrowRight size={14}/></Link></div>
          {data.recentActivity?.length ? <div className="activity overview-activity">{data.recentActivity.slice(0, 6).map((activity) => <div className="activity-row" key={activity.id}><div className="activity-icon"><Activity size={15}/></div><div><strong>{activity.eventType.replace(/[._]/g, " ")}</strong>{activity.target && <div className="subtle">{activity.target}</div>}<div className="subtle">{new Date(activity.createdAt).toLocaleString()}</div></div></div>)}</div> : <div className="empty">No recent activity yet.</div>}
        </section>
        <section className="card"><div className="overview-card-heading"><div><h2>Recommended Actions</h2><p className="subtle">Keep your fleet up to date</p></div><Play size={18} className="subtle"/></div>
          <div className="quick-action-list"><Link href="/applications"><span><ScanSearch size={17}/></span><div><strong>Scan applications</strong><small>Refresh installed software inventory</small></div><ArrowRight size={16}/></Link><Link href="/updates"><span><RefreshCw size={17}/></span><div><strong>Review updates</strong><small>{data.applications.updatesAvailable} updates ready to review</small></div><ArrowRight size={16}/></Link><Link href="/settings"><span><ShieldCheck size={17}/></span><div><strong>Pair a device</strong><small>Connect a Windows agent</small></div><ArrowRight size={16}/></Link></div>
        </section>
      </div>
    </>}
  </div>;
}
