"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { AppIcon } from "../../components/AppIcon";
import { api } from "../lib/api";

type Severity = "critical" | "high" | "medium" | "low";
type RiskFilter = "all" | Exclude<Severity, "low">;

type Application = {
  id: string;
  displayName: string;
  publisher?: string;
  packageId?: string;
  installedVersion?: string;
  availableVersion?: string;
  source?: string;
};

type Finding = {
  id: string;
  packageId: string;
  severity?: string;
  risk?: string;
  riskLevel?: string;
  advisoryId?: string;
  affectedRange?: string;
  source?: string;
};

type SecurityRow = {
  key: string;
  applicationId?: string;
  applicationName: string;
  publisher?: string;
  packageId?: string;
  installedVersion?: string;
  availableVersion?: string;
  source?: string;
  advisoryId?: string;
  severity: Severity;
  canUpdate: boolean;
};

type UpdatePreview = {
  applicationId: string;
  packageId: string;
  installedVersion?: string;
  targetVersion: string;
  source?: string;
  rowKey: string;
  applicationName: string;
};

type ActionState = "updating" | "queued";

const severityOrder: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function classifyVersionGap(installedVersion?: string, availableVersion?: string): Severity {
  if (!installedVersion || !availableVersion) return "medium";

  const parseVersion = (version: string) => {
    const match = version.match(/^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/i);
    return match ? match.slice(1, 4).map((part) => Number(part || 0)) : null;
  };
  const installed = parseVersion(installedVersion);
  const available = parseVersion(availableVersion);
  if (!installed || !available) return "medium";
  if (installed[0] !== available[0]) return "critical";
  if (installed[1] !== available[1]) return "high";
  return "medium";
}

function findingSeverity(findings: Finding[], installedVersion?: string, availableVersion?: string): Severity {
  const severities = findings.map((finding) => {
    const raw = String(finding.severity || finding.risk || finding.riskLevel || "").toLowerCase();
    if (raw === "critical" || raw === "high" || raw === "medium" || raw === "low") return raw as Severity;
    if (raw === "moderate") return "medium";
    return undefined;
  }).filter((severity): severity is Severity => Boolean(severity));

  return severities.sort((left, right) => severityOrder[left] - severityOrder[right])[0]
    || classifyVersionGap(installedVersion, availableVersion);
}

function buildSecurityRows(findings: Finding[], updates: Application[], applications: Application[]): SecurityRow[] {
  const applicationForUpdate = (update: Application) =>
    applications.find((application) => application.id === update.id)
    || applications.find((application) => application.packageId === update.packageId);
  const rows: SecurityRow[] = updates.map((update) => {
    const application = applicationForUpdate(update);
    const relatedFindings = findings.filter((finding) => finding.packageId === update.packageId);
    const app = application || update;
    return {
      key: `update:${update.id}`,
      applicationId: update.id,
      applicationName: app.displayName || update.packageId || "Unknown application",
      publisher: app.publisher,
      packageId: app.packageId || update.packageId,
      installedVersion: app.installedVersion || update.installedVersion,
      availableVersion: app.availableVersion || update.availableVersion,
      source: relatedFindings[0]?.source || app.source,
      advisoryId: relatedFindings.map((finding) => finding.advisoryId).filter(Boolean).join(", "),
      severity: findingSeverity(relatedFindings, app.installedVersion || update.installedVersion, app.availableVersion || update.availableVersion),
      canUpdate: true,
    };
  });

  const updatePackages = new Set(updates.map((update) => update.packageId).filter(Boolean));
  const findingsByPackage = new Map<string, Finding[]>();
  for (const finding of findings) {
    if (updatePackages.has(finding.packageId)) continue;
    const grouped = findingsByPackage.get(finding.packageId) || [];
    grouped.push(finding);
    findingsByPackage.set(finding.packageId, grouped);
  }

  for (const [packageId, packageFindings] of findingsByPackage) {
    const application = applications.find((item) => item.packageId === packageId);
    const firstFinding = packageFindings[0];
    rows.push({
      key: `finding:${packageId}`,
      applicationId: application?.id,
      applicationName: application?.displayName || packageId || "Unknown application",
      publisher: application?.publisher,
      packageId,
      installedVersion: application?.installedVersion,
      availableVersion: application?.availableVersion,
      source: firstFinding?.source || application?.source,
      advisoryId: packageFindings.map((finding) => finding.advisoryId).filter(Boolean).join(", "),
      severity: findingSeverity(packageFindings, application?.installedVersion, application?.availableVersion),
      canUpdate: false,
    });
  }

  return rows.sort((left, right) =>
    severityOrder[left.severity] - severityOrder[right.severity]
    || left.applicationName.localeCompare(right.applicationName)
  );
}

export default function SecurityPage() {
  const [rows, setRows] = useState<SecurityRow[]>([]);
  const [totalApplications, setTotalApplications] = useState(0);
  const [filter, setFilter] = useState<RiskFilter>("all");
  const [preview, setPreview] = useState<UpdatePreview | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [actions, setActions] = useState<Record<string, ActionState>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setError("");
      try {
        const [findings, updates, applicationResponse] = await Promise.all([
          api("/security/findings") as Promise<Finding[]>,
          api("/updates") as Promise<Application[]>,
          api("/applications?page=1&limit=100") as Promise<{ items: Application[]; pagination?: { total?: number } }>,
        ]);
        const applications = applicationResponse.items || [];
        setRows(buildSecurityRows(findings, updates, applications));
        setTotalApplications(applicationResponse.pagination?.total ?? applications.length);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Unable to load security insights");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  const counts = useMemo(() => ({
    critical: rows.filter((row) => row.severity === "critical").length,
    high: rows.filter((row) => row.severity === "high").length,
    medium: rows.filter((row) => row.severity === "medium").length,
  }), [rows]);

  const healthyApps = Math.max(0, totalApplications - new Set(rows.map((row) => row.applicationId).filter(Boolean)).size);
  const score = Math.max(0, 100 - counts.critical * 20 - counts.high * 10 - counts.medium * 5 - rows.filter((row) => row.severity === "low").length * 2);
  const filteredRows = filter === "all" ? rows : rows.filter((row) => row.severity === filter);

  async function openPreview(row: SecurityRow) {
    if (!row.applicationId) return;
    setError("");
    setPreviewing(row.key);
    try {
      const details = await api(`/updates/${row.applicationId}/preview`, { method: "POST" });
      setPreview({ ...details, rowKey: row.key, applicationName: row.applicationName });
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "Unable to prepare this update");
    } finally {
      setPreviewing(null);
    }
  }

  async function executeUpdate() {
    if (!preview) return;
    setError("");
    setMessage("");
    setActions((current) => ({ ...current, [preview.rowKey]: "updating" }));
    try {
      const job = await api(`/updates/${preview.applicationId}/execute`, {
        method: "POST",
        body: JSON.stringify({ targetVersion: preview.targetVersion, confirmed: true }),
      });
      setActions((current) => ({ ...current, [preview.rowKey]: "queued" }));
      setMessage(`Update job ${job.id} was queued and recorded in History.`);
      setPreview(null);
    } catch (updateError) {
      setActions((current) => {
        const next = { ...current };
        delete next[preview.rowKey];
        return next;
      });
      setError(updateError instanceof Error ? updateError.message : "Unable to queue this update");
    }
  }

  function severityLabel(severity: Severity) {
    return severity.charAt(0).toUpperCase() + severity.slice(1);
  }

  return (
    <div className="content">
      <div className="page-head">
        <div>
          <h1>Security insights</h1>
          <div className="subtle">Prioritize application risks and apply verified updates</div>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      {message && <div className="security-message" role="status"><CheckCircle2 size={18}/><span>{message}</span><a href="/history">View History</a></div>}

      <div className="security-summary">
        <button className={`security-risk-card security-critical ${filter === "critical" ? "active" : ""}`} onClick={() => setFilter(filter === "critical" ? "all" : "critical")} aria-pressed={filter === "critical"}>
          <span className="security-risk-icon"><AlertTriangle size={18}/></span><span className="security-risk-copy"><span>Critical</span><strong>{counts.critical}</strong></span>
        </button>
        <button className={`security-risk-card security-high ${filter === "high" ? "active" : ""}`} onClick={() => setFilter(filter === "high" ? "all" : "high")} aria-pressed={filter === "high"}>
          <span className="security-risk-icon"><AlertTriangle size={18}/></span><span className="security-risk-copy"><span>High</span><strong>{counts.high}</strong></span>
        </button>
        <button className={`security-risk-card security-medium ${filter === "medium" ? "active" : ""}`} onClick={() => setFilter(filter === "medium" ? "all" : "medium")} aria-pressed={filter === "medium"}>
          <span className="security-risk-icon"><AlertTriangle size={18}/></span><span className="security-risk-copy"><span>Medium</span><strong>{counts.medium}</strong></span>
        </button>
        <div className="security-health-card">
          <span className="security-health-icon"><ShieldCheck size={19}/></span>
          <div><span>Security Score</span><strong>{score}<small>/100</small></strong><span className="security-health-note">{healthyApps} healthy apps</span></div>
        </div>
      </div>

      <div className="security-list-head">
        <div><h2>Application risks</h2><span className="subtle">{filteredRows.length} {filter === "all" ? "items" : `${filter} items`}</span></div>
        <div className="security-filters" aria-label="Filter by risk">
          {(["all", "critical", "high", "medium"] as RiskFilter[]).map((option) => (
            <button key={option} className={`security-filter ${filter === option ? "active" : ""}`} onClick={() => setFilter(option)} aria-pressed={filter === option}>
              {option === "all" ? "All" : severityLabel(option)}
            </button>
          ))}
        </div>
      </div>

      <div className="card table-wrap security-table">
        <table>
          <thead><tr><th>Application</th><th>Risk</th><th>Versions</th><th>Advisory / Source</th><th></th></tr></thead>
          <tbody>
            {filteredRows.map((row) => {
              const action = actions[row.key];
              const pending = previewing === row.key || action === "updating";
              return (
                <tr key={row.key}>
                  <td>
                    <div className="security-app-cell">
                      <AppIcon name={row.applicationName} publisher={row.publisher} packageId={row.packageId} size="sm"/>
                      <div><strong>{row.applicationName}</strong><span>{row.publisher || row.packageId || "Installed application"}</span></div>
                    </div>
                  </td>
                  <td><span className={`badge security-severity security-severity-${row.severity}`}>{severityLabel(row.severity)}</span></td>
                  <td><div className="security-versions"><span>{row.installedVersion || "Unknown"}</span><span className="security-version-arrow">→</span><strong>{row.availableVersion || "No verified fix"}</strong></div></td>
                  <td><div className="security-source"><strong>{row.advisoryId || "Version update"}</strong><span>{row.source || "Verified package source"}</span></div></td>
                  <td>
                    <button className="btn btn-primary security-fix-button" disabled={!row.canUpdate || pending || action === "queued"} onClick={() => openPreview(row)}>
                      {action === "queued" ? "Queued / Fixed" : pending ? "Updating..." : row.canUpdate ? "Update / Fix" : "No fix available"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && !filteredRows.length && <div className="empty">{rows.length ? "No applications match this risk filter." : "No security findings or available fixes were found."}</div>}
        {loading && <div className="loading">Loading security insights...</div>}
      </div>

      {preview && (
        <div className="dialog-backdrop" role="presentation">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="security-update-title">
            <h2 id="security-update-title">Confirm application fix</h2>
            <p className="subtle">Review the package and target version before the update is queued.</p>
            <div className="card">
              <dl><dt>Application</dt><dd>{preview.applicationName}</dd><dt>Package</dt><dd>{preview.packageId}</dd><dt>Installed version</dt><dd>{preview.installedVersion || "Unknown"}</dd><dt>Target version</dt><dd><strong>{preview.targetVersion}</strong></dd><dt>Source</dt><dd>{preview.source || "Unknown"}</dd></dl>
            </div>
            <div className="dialog-actions">
              <button className="btn" onClick={() => setPreview(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={executeUpdate}>Confirm update</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
