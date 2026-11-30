"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Search, ScanSearch, ChevronLeft, ChevronRight, PackageCheck, PackageX, Layers3, X, FileJson } from "lucide-react";
import Link from "next/link";
import { api } from "../lib/api";
import { AppIcon } from "../../components/AppIcon";

type Device = { id: string; name: string; status: string };
type ScanJob = { id: string; state: string; deviceName?: string; createdAt?: string };

function exportCsv(rows: any[]) {
  const columns = ["displayName", "publisher", "installedVersion", "packageId", "matchStatus", "availableVersion", "lastScannedAt", "source", "deviceName"];
  const csv = [columns.join(","), ...rows.map((row) => columns.map((key) => `"${String(row[key] ?? "").replace(/"/g, '""')}"`).join(","))].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "updatepilot-applications.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function exportJson(rows: any[]) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" }));
  link.download = "updatepilot-applications.json";
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function ApplicationsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [pagination, setPagination] = useState<any>();
  const [devices, setDevices] = useState<Device[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [exportFormat, setExportFormat] = useState<"csv" | "json">("csv");
  const [deviceId, setDeviceId] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [targetDevice, setTargetDevice] = useState("");
  const [scanJob, setScanJob] = useState<ScanJob | null>(null);
  const [scanError, setScanError] = useState("");

  const load = useCallback(async (p = 1, s = search, st = status, selectedDeviceId = deviceId) => {
    setError("");
    try {
      const requestStatus = st;
      const [data, connected, history] = await Promise.all([
        api(`/applications?search=${encodeURIComponent(s)}&status=${encodeURIComponent(requestStatus)}&deviceId=${encodeURIComponent(selectedDeviceId)}&page=${p}&limit=100`),
        api("/devices"),
        api("/history"),
      ]);
      const lastScanByDevice = new Map<string, string>();
      history.filter((job: any) => job.kind === "scan").forEach((job: any) => {
        const current = lastScanByDevice.get(job.deviceId);
        if (!current || job.createdAt > current) lastScanByDevice.set(job.deviceId, job.createdAt);
      });
      setRows((data.items ?? []).map((row: any) => ({ ...row, lastScannedAt: row.lastScannedAt || row.updatedAt || lastScanByDevice.get(row.deviceId) })));
      setPagination(data.pagination);
      setDevices(connected);
      setPage(p);
      if (!targetDevice && connected.length) setTargetDevice(connected.find((device: Device) => device.status === "online")?.id ?? connected[0].id);
    } catch (cause: any) { setError(cause.message || "Could not load applications."); }
  }, [search, status, targetDevice, deviceId]);

  useEffect(() => { void load(1, "", ""); }, []);
  useEffect(() => {
    if (!scanJob || !["queued", "running", "awaiting_agent"].includes(scanJob.state)) return;
    const timer = window.setInterval(async () => {
      try {
        const latest = await api(`/scans/${scanJob.id}`);
        setScanJob({ ...latest, deviceName: latest.deviceName ?? scanJob.deviceName });
        if (latest.state === "completed") void load(1);
      } catch (cause: any) { setScanError(cause.message || "Could not check scan progress."); }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [scanJob?.id, scanJob?.state, load]);

  const visibleRows = useMemo(() => rows.filter((row) => (!deviceId || row.deviceId === deviceId) && (status !== "updates" || (row.availableVersion && row.availableVersion !== row.installedVersion))), [rows, deviceId, status]);
  const matchedCount = rows.filter((row) => row.matchStatus === "matched").length;
  const unmatchedCount = rows.filter((row) => row.matchStatus !== "matched").length;
  const terminal = scanJob && ["completed", "failed"].includes(scanJob.state);

  async function startScan() {
    if (!targetDevice) { setScanError("Pair a device before starting a scan."); return; }
    setScanError("");
    try {
      const job = await api(`/devices/${targetDevice}/scans`, { method: "POST" });
      setScanJob({ ...job, deviceName: devices.find((device) => device.id === targetDevice)?.name });
    } catch (cause: any) { setScanError(cause.message || "Could not start the inventory scan."); }
  }

  return <div className="content">
    <div className="page-head"><div><h1>Applications</h1><div className="subtle">Installed software inventory from local agent scans.</div></div><button className="btn btn-primary" onClick={() => { setScanOpen(true); setScanError(""); }}><ScanSearch size={16}/> Run Scan</button></div>
    {error && <div className="error">{error}</div>}
    {scanJob && !terminal && <div className="scan-live-banner" role="status"><span className="activity-icon"><ScanSearch size={16}/></span><div><strong>Software Scan in Progress</strong><span>{scanJob.deviceName || "Selected device"} · {scanJob.state.replace("_", " ")}</span></div><div className="scan-banner-track"><span style={{ width: scanJob.state === "running" ? "68%" : "22%" }}/></div></div>}
    <div className="app-summary" aria-label="Application summary">
      <div className="app-stat"><span className="app-stat-icon"><Layers3 size={17}/></span><div><span className="app-stat-label">Total Installed</span><strong>{pagination?.total ?? rows.length}</strong></div></div>
      <div className="app-stat"><span className="app-stat-icon app-stat-success"><PackageCheck size={17}/></span><div><span className="app-stat-label">Matched / Updatable</span><strong>{matchedCount}</strong></div></div>
      <div className="app-stat"><span className="app-stat-icon app-stat-warning"><PackageX size={17}/></span><div><span className="app-stat-label">Other / Unmatched</span><strong>{unmatchedCount}</strong></div></div>
    </div>
    <div className="application-tabs" role="tablist" aria-label="Application match status">
      {[["", "All Discovered Software"], ["updates", "Updates Available"], ["unmatched", "Unmatched Software"], ["matched", "Matched"], ["unsupported", "Unsupported"]].map(([value, label]) => <button key={value} role="tab" aria-selected={status === value} className={`application-tab${status === value ? " active" : ""}`} onClick={() => { setStatus(value); void load(1, search, value); }}>{label}</button>)}
    </div>
    <div className="toolbar app-toolbar"><div className="app-search"><Search size={16}/><input className="input" aria-label="Search applications" placeholder="Search by name, publisher, or package" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => event.key === "Enter" && void load(1, event.currentTarget.value, status)}/></div>
      <select className="select" aria-label="Filter by device" value={deviceId} onChange={(event) => { setDeviceId(event.target.value); void load(1, search, status, event.target.value); }}><option value="">All devices</option>{devices.map((device) => <option value={device.id} key={device.id}>{device.name}</option>)}</select>
      <button className="btn" onClick={() => void load(1)}><Search size={16}/> Search</button><select className="select" aria-label="Inventory export format" value={exportFormat} onChange={(event) => setExportFormat(event.target.value as "csv" | "json")}><option value="csv">CSV</option><option value="json">JSON</option></select><button className="btn" onClick={() => exportFormat === "csv" ? exportCsv(visibleRows.map((row) => ({ ...row, deviceName: devices.find((device) => device.id === row.deviceId)?.name }))) : exportJson(visibleRows)} disabled={!visibleRows.length}>{exportFormat === "csv" ? <Download size={16}/> : <FileJson size={16}/>} Export Inventory</button>
    </div>
    <div className="card table-wrap app-table"><table><thead><tr><th>Application</th><th>Device</th><th>Installed version</th><th>Status</th><th>Source &amp; ID</th><th>Last scanned</th><th>Action</th></tr></thead><tbody>{visibleRows.map((row) => {
      const updateAvailable = Boolean(row.availableVersion && row.availableVersion !== row.installedVersion);
      const statusLabel = updateAvailable ? "Update Available" : row.matchStatus === "matched" ? "Up to Date" : row.matchStatus === "unsupported" ? "Unsupported" : "Unmatched";
      const statusVariant = updateAvailable ? "warning" : row.matchStatus === "matched" ? "success" : row.matchStatus === "unsupported" ? "muted" : "danger";
      return <tr key={row.id}><td><div className="app-name-cell"><AppIcon name={row.displayName} publisher={row.publisher} packageId={row.packageId}/><div><strong>{row.displayName}</strong><span>{row.publisher || "Installed application"}</span></div></div></td><td>{devices.find((device) => device.id === row.deviceId)?.name || "—"}</td><td>{row.installedVersion || "Unknown"}</td><td><span className={`badge badge-${statusVariant}`}>{statusLabel}</span>{updateAvailable && <div className="app-secondary">Available: {row.availableVersion}</div>}</td><td><div className="application-source-cell"><span>{row.source || "Unknown source"}</span><code>{row.packageId || "No package ID"}</code></div></td><td>{row.lastScannedAt ? new Date(row.lastScannedAt).toLocaleString() : "—"}</td><td>{updateAvailable ? <Link className="btn app-action-button" href="/updates">Update</Link> : "—"}</td></tr>;
    })}</tbody></table>{!visibleRows.length && !error && <div className="empty">No applications found. Pair an agent and run a scan.</div>}</div>
    {pagination && <div className="toolbar" style={{ justifyContent: "flex-end", marginTop: 14 }}><button className="icon-btn" aria-label="Previous page" disabled={page <= 1} onClick={() => void load(page - 1)}><ChevronLeft size={17}/></button><span className="subtle">Page {pagination.page} of {pagination.pages || 1}</span><button className="icon-btn" aria-label="Next page" disabled={page >= pagination.pages} onClick={() => void load(page + 1)}><ChevronRight size={17}/></button></div>}
    {scanOpen && <div className="dialog-backdrop" role="presentation"><div className="dialog scan-dialog" role="dialog" aria-modal="true" aria-labelledby="scan-title"><div className="dialog-title-row"><div><h2 id="scan-title">Trigger WinGet System Scan</h2><p className="subtle">Choose the device whose installed applications you want to refresh.</p></div><button className="icon-btn" aria-label="Close scan dialog" onClick={() => setScanOpen(false)}><X size={17}/></button></div>
      {!scanJob ? <><div className="field"><label htmlFor="scan-device">Target Device</label><select id="scan-device" className="select" value={targetDevice} onChange={(event) => setTargetDevice(event.target.value)}><option value="">Select a device</option>{devices.filter((device) => device.status !== "revoked").map((device) => <option key={device.id} value={device.id}>{device.name} · {device.status}</option>)}</select></div>{scanError && <div className="error" role="alert">{scanError}</div>}<div className="dialog-actions"><button className="btn" onClick={() => setScanOpen(false)}>Cancel</button><button className="btn btn-primary" onClick={() => void startScan()}><ScanSearch size={16}/> Start Scan</button></div></> : <div className="scan-progress" role="status"><div className="scan-progress-heading"><span className="activity-icon"><ScanSearch size={17}/></span><div><strong>{scanJob.state === "completed" ? "Inventory scan complete" : scanJob.state === "failed" ? "Scan failed" : "Scanning device…"}</strong><div className="subtle">{scanJob.deviceName || "Selected device"} · {scanJob.state.replace("_", " ")}</div></div></div><div className="progress-track"><span className={terminal ? "progress-done" : ""} style={{ width: scanJob.state === "queued" || scanJob.state === "awaiting_agent" ? "22%" : scanJob.state === "running" ? "68%" : "100%" }}/></div><p className="subtle">{scanJob.state === "queued" || scanJob.state === "awaiting_agent" ? "Waiting for the agent to accept this scan." : scanJob.state === "running" ? "Reading installed applications and matching versions." : scanJob.state === "completed" ? "Your application inventory has been refreshed." : "The agent could not complete this scan."}</p>{scanError && <div className="error">{scanError}</div>}{terminal && <div className="dialog-actions"><button className="btn btn-primary" onClick={() => { setScanOpen(false); setScanJob(null); }}>Done</button></div>}</div>}
    </div></div>}
  </div>;
}
