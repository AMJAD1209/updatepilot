"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Download, Search, ScanSearch, X, FileJson } from "lucide-react";
import { api } from "../lib/api";
import { AppIcon } from "../../components/AppIcon";

function exportCsv(rows: any[]) {
  const columns = ["id", "kind", "eventType", "state", "applicationName", "deviceName", "targetVersion", "target", "createdAt", "errorSummary", "metadata"];
  const csv = [columns.join(","), ...rows.map((row) => columns.map((key) => {
    const value = row[key];
    const text = value == null ? "" : typeof value === "string" ? value : JSON.stringify(value) ?? String(value);
    return `"${text.replace(/"/g, '""')}"`;
  }).join(","))].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "updatepilot-history.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function exportJson(rows: any[]) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" }));
  link.download = "updatepilot-history.json";
  link.click();
  URL.revokeObjectURL(link.href);
}

export default function HistoryPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [exportFormat, setExportFormat] = useState<"csv" | "json">("csv");
  const [inspected, setInspected] = useState<any>(null);

  useEffect(() => {
    Promise.all([api("/history"), api("/devices")])
      .then(([history, connected]) => { setRows(history); setDevices(connected); })
      .catch((cause: any) => setError(cause.message || "Could not load history."));
  }, []);
  const filtered = useMemo(() => rows.filter((row) => {
    const matchesKind = !kind || (kind === "update" ? ["update", "upgrade"].includes(row.kind) : row.kind === kind);
    const deviceName = row.deviceName || devices.find((device) => device.id === row.deviceId)?.name || "";
    const matchesSearch = `${row.applicationName ?? ""} ${row.packageId ?? ""} ${row.eventType ?? ""} ${row.target ?? ""} ${JSON.stringify(row.metadata ?? "")} ${deviceName} ${row.id} ${row.state} ${row.targetVersion ?? ""}`.toLowerCase().includes(search.toLowerCase());
    return matchesKind && matchesSearch;
  }), [rows, kind, search]);

  return <div className="content">
    <div className="page-head history-page-head"><div><h1>History</h1><div className="subtle">A searchable audit trail of events, scans, and update jobs.</div></div><div className="history-export-controls"><select className="select" aria-label="Update history export format" value={exportFormat} onChange={(event) => setExportFormat(event.target.value as "csv" | "json")}><option value="csv">CSV</option><option value="json">JSON</option></select><button className="btn" onClick={() => { const data = filtered.map((row) => ({ ...row, deviceName: row.deviceName || devices.find((device) => device.id === row.deviceId)?.name })); exportFormat === "csv" ? exportCsv(data) : exportJson(data); }} disabled={!filtered.length}>{exportFormat === "csv" ? <Download size={16}/> : <FileJson size={16}/>} Export Update History</button></div></div>
    {error && <div className="error">{error}</div>}
    <div className="history-toolbar toolbar app-toolbar"><div className="app-search"><Search size={16}/><input className="input" aria-label="Search history" placeholder="Search application, device, job, or status" value={search} onChange={(event) => setSearch(event.target.value)}/></div><select className="select" aria-label="Filter history by type" value={kind} onChange={(event) => setKind(event.target.value)}><option value="">All Action Types</option><option value="scan">Scans</option><option value="update">Updates</option><option value="audit">Audit events</option></select><span className="subtle">{filtered.length} records</span></div>
    <div className="card table-wrap app-table"><table><thead><tr><th>Action</th><th>Type</th><th>State</th><th>Target</th><th>Created</th><th></th></tr></thead><tbody>{filtered.map((row) => { const isUpdate = ["update", "upgrade"].includes(row.kind); const isAudit = row.kind === "audit"; const name = row.applicationName || row.packageId || row.target || row.targetVersion || "Unknown application"; const deviceName = row.deviceName || devices.find((device) => device.id === row.deviceId)?.name; const eventLabel = row.eventType?.replace(/[._]/g, " ") || "Audit event"; return <tr key={row.id}><td><div className="history-job">{isUpdate ? <AppIcon name={name} packageId={row.packageId} size="sm"/> : <span className="history-scan-icon">{isAudit ? <Activity size={18}/> : <ScanSearch size={18}/>}</span>}<div><strong>{isUpdate ? name : isAudit ? eventLabel : "Installed Applications Scan"}</strong>{deviceName && <span className="history-device">{deviceName}</span>}<code>{row.id}</code></div></div></td><td><span className="badge badge-muted">{isUpdate ? "update" : isAudit ? "audit" : row.kind}</span></td><td><span className={`badge badge-${row.state === "completed" ? "success" : row.state === "failed" ? "danger" : "muted"}`}>{row.state?.replace("_", " ")}</span></td><td>{row.targetVersion || row.errorSummary || row.target || row.packageId || "—"}</td><td>{row.createdAt ? new Date(row.createdAt).toLocaleString() : "—"}</td><td><button className="btn history-inspect" onClick={() => setInspected({ ...row, deviceName })}>Inspect</button></td></tr>; })}</tbody></table>{!filtered.length && !error && <div className="empty">{rows.length ? "No history entries match these filters." : "No history events yet."}</div>}</div>
    {inspected && <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setInspected(null)}><div className="dialog history-dialog" role="dialog" aria-modal="true" aria-labelledby="history-inspect-title"><div className="dialog-title-row"><div><h2 id="history-inspect-title">Job details</h2><p className="subtle">{inspected.kind === "audit" ? inspected.eventType?.replace(/[._]/g, " ") : inspected.kind === "scan" ? "Inventory scan" : inspected.applicationName || inspected.packageId || "Update job"}</p></div><button className="icon-btn" aria-label="Close job details" onClick={() => setInspected(null)}><X size={17}/></button></div><dl className="detail-list">{[["Job ID", inspected.id], ["Type", inspected.kind], ["Action", inspected.eventType], ["State", inspected.state], ["Device", inspected.deviceName || inspected.deviceId], ["Application", inspected.applicationName], ["Package", inspected.packageId], ["Target", inspected.target], ["Installed version", inspected.beforeVersion], ["Target version", inspected.targetVersion], ["Created", inspected.createdAt ? new Date(inspected.createdAt).toLocaleString() : undefined], ["Started", inspected.startedAt ? new Date(inspected.startedAt).toLocaleString() : undefined], ["Finished", inspected.endedAt ? new Date(inspected.endedAt).toLocaleString() : undefined], ["Error", inspected.errorSummary]].filter(([, value]) => value).map(([label, value]) => <div key={label as string}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><h3 className="history-json-heading">Full JSON payload</h3><pre className="history-json"><code>{JSON.stringify(inspected, null, 2)}</code></pre><div className="dialog-actions"><button className="btn btn-primary" onClick={() => setInspected(null)}>Close</button></div></div></div>}
  </div>;
}
