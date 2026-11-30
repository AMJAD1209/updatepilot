"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, MonitorCog, Plus, RefreshCw, ShieldAlert } from "lucide-react";
import { api } from "../lib/api";
import "./settings.css";

type Settings = {
  theme: "light" | "dark" | "system";
  scanPreferences: string;
  updateConfirmation: boolean;
  notifications: boolean;
  retentionDays: number;
};

type Device = {
  id: string;
  name: string;
  status: string;
  agentVersion?: string;
  lastSeenAt?: string;
};

type Pairing = {
  pairingCode: string;
  expiresAt?: string;
};

const defaultSettings: Settings = {
  theme: "system",
  scanPreferences: "manual",
  updateConfirmation: true,
  notifications: false,
  retentionDays: 90,
};

export default function SettingsPage() {
  const [tab, setTab] = useState<"agents" | "preferences">("agents");
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [devices, setDevices] = useState<Device[]>([]);
  const [deviceName, setDeviceName] = useState("Windows PC");
  const [osVersion, setOsVersion] = useState("Windows 11");
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [pairingOpen, setPairingOpen] = useState(false);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadDevices() {
    try {
      setDevices(await api("/devices"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load connected devices.");
    }
  }

  useEffect(() => {
    void loadDevices();
    api("/settings")
      .then(setSettings)
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Could not load preferences."));
  }, []);

  async function generatePairingCode() {
    setError("");
    setMessage("");
    setPairingLoading(true);
    try {
      const generatedPairing = await api("/agents/pairing-codes", {
        method: "POST",
        body: JSON.stringify({ name: deviceName, osVersion, agentVersion: "0.3.1" }),
      });
      setPairing({ pairingCode: generatedPairing.pairingCode, expiresAt: generatedPairing.expiresAt });
      setCopied(false);
      await loadDevices();
    } catch (pairingError) {
      setError(pairingError instanceof Error ? pairingError.message : "Could not generate a pairing code.");
    } finally {
      setPairingLoading(false);
    }
  }

  async function copyPairingCode() {
    if (!pairing) return;
    try {
      let copiedToClipboard = false;
      try {
        await navigator.clipboard?.writeText(pairing.pairingCode);
        copiedToClipboard = Boolean(navigator.clipboard?.writeText);
      } catch {
        copiedToClipboard = false;
      }
      if (!copiedToClipboard) {
        const codeInput = document.createElement("textarea");
        codeInput.value = pairing.pairingCode;
        codeInput.setAttribute("readonly", "");
        codeInput.style.position = "fixed";
        codeInput.style.opacity = "0";
        document.body.appendChild(codeInput);
        codeInput.select();
        copiedToClipboard = document.execCommand("copy");
        codeInput.remove();
      }
      if (!copiedToClipboard) throw new Error("Clipboard access is unavailable in this browser.");
      setError("");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (copyError) {
      setError(copyError instanceof Error ? `Could not copy pairing code: ${copyError.message}` : "Could not copy pairing code.");
    }
  }

  async function saveSettings() {
    setError("");
    setMessage("");
    try {
      await api("/settings", { method: "PUT", body: JSON.stringify(settings) });
      setMessage("Settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save settings.");
    }
  }

  async function revoke(id: string) {
    if (!confirm("Revoke this agent credential?")) return;
    setError("");
    try {
      await api(`/devices/${id}/revoke`, { method: "POST" });
      await loadDevices();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "Could not revoke this device.");
    }
  }

  async function scan(id: string) {
    setError("");
    setMessage("");
    try {
      await api(`/devices/${id}/scans`, { method: "POST" });
      setMessage("Scan job queued for the agent.");
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : "Could not queue a scan.");
    }
  }

  return (
    <div className="content settings-page">
      <div className="page-head settings-page-head">
        <div>
          <h1>Settings &amp; Agent Management</h1>
          <div className="subtle">Manage connected devices and platform preferences</div>
        </div>
        <div className="settings-tabs" role="tablist" aria-label="Settings sections">
          <button type="button" role="tab" aria-selected={tab === "agents"} className={`settings-tab${tab === "agents" ? " active" : ""}`} onClick={() => setTab("agents")}>
            Agent &amp; Devices
          </button>
          <button type="button" role="tab" aria-selected={tab === "preferences"} className={`settings-tab${tab === "preferences" ? " active" : ""}`} onClick={() => setTab("preferences")}>
            Preferences &amp; System
          </button>
        </div>
      </div>

      {error && !pairingOpen && <div className="error" role="alert">{error}</div>}
      {message && <div className="settings-message" role="status">{message}</div>}

      {tab === "agents" ? (
        <>
          <section className="card agent-hero">
            <div className="agent-hero-top">
              <div className="agent-hero-icon"><MonitorCog size={25} /></div>
              <div className="agent-release-badges">
                <span className="badge badge-muted">Windows Desktop Agent v0.3.1</span>
                <span className="badge badge-success">Official Release</span>
              </div>
            </div>
            <h2>Download UpdatePilot Windows Agent</h2>
            <p className="subtle">Connect Windows devices to inventory applications, detect updates, and run approved scans.</p>
            <div className="agent-chips">
              <span>Windows 10/11 (x64/ARM64)</span>
              <span>WinGet CLI (Preinstalled)</span>
              <span>Node.js or Standalone EXE</span>
            </div>
            <div className="agent-actions">
              <a className="btn btn-primary" href="/downloads/UpdatePilot-Agent.exe" download="UpdatePilot-Agent.exe">
                <Download size={17} /> Download for Windows
              </a>
              <div className="agent-pair-controls">
                <button className="btn" type="button" onClick={() => { setPairingOpen(true); setPairing(null); setError(""); }}>
                  <Plus size={17} /> Generate Pairing Code
                </button>
              </div>
            </div>
            <div className="smartscreen-notice">
              <ShieldAlert size={19} />
              <span><strong>Windows SmartScreen notice:</strong> The agent may show a SmartScreen prompt on first launch. Choose <strong>More info</strong>, then <strong>Run anyway</strong> to continue.</span>
            </div>
          </section>

          <div className="settings-agent-grid">
            <section className="card setup-guide">
              <div className="settings-section-title">
                <div><h2>Step-by-Step Setup Guide</h2><p className="subtle">Pair a Windows device in a few steps.</p></div>
              </div>
              <ol className="setup-guide-list">
                <li><span className="setup-step-number">1</span><div><strong>Download and run UpdatePilot-Agent.exe</strong><p>Save the standalone EXE on the Windows device you want to manage, then double-click it.</p></div></li>
                <li><span className="setup-step-number">2</span><div><strong>Click + Generate Pairing Code</strong><p>Create a one-time code for this device from the dashboard.</p></div></li>
                <li><span className="setup-step-number">3</span><div><strong>Paste the code into the UpdatePilot Agent window</strong><p>The agent will pair and connect automatically.</p></div></li>
              </ol>
            </section>

            <section className="card devices-section">
              <div className="settings-section-title">
                <div><h2>Connected devices</h2><p className="subtle">Manage paired Windows agents.</p></div>
                <button className="icon-btn" type="button" onClick={() => void loadDevices()} aria-label="Refresh connected devices"><RefreshCw size={16} /></button>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Device</th><th>Status</th><th>Agent</th><th>Last seen</th><th>Actions</th></tr></thead>
                  <tbody>
                    {devices.map((device) => (
                      <tr key={device.id}>
                        <td><strong>{device.name}</strong></td>
                        <td><span className={`badge ${device.status === "online" ? "badge-success" : "badge-muted"}`}>{device.status}</span></td>
                        <td>{device.agentVersion || "Unknown"}</td>
                        <td>{device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : "Never"}</td>
                        <td className="device-actions">
                          <button className="btn" type="button" onClick={() => void scan(device.id)}>Run scan</button>
                          <button className="btn btn-danger" type="button" onClick={() => void revoke(device.id)}>Revoke</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!devices.length && <div className="empty">No connected devices yet.</div>}
              </div>
            </section>
          </div>
        </>
      ) : (
        <section className="card preferences-card">
          <h2>Preferences &amp; System</h2>
          <p className="subtle">Customize dashboard behavior and data retention.</p>
          <div className="field">
            <label htmlFor="theme">Theme</label>
            <select id="theme" className="select" value={settings.theme} onChange={(event) => setSettings({ ...settings, theme: event.target.value as Settings["theme"] })}>
              <option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="scan">Scan preference</label>
            <select id="scan" className="select" value={settings.scanPreferences} onChange={(event) => setSettings({ ...settings, scanPreferences: event.target.value })}>
              <option value="manual">Manual</option>
            </select>
          </div>
          <div className="field"><label><input type="checkbox" checked={settings.updateConfirmation} onChange={(event) => setSettings({ ...settings, updateConfirmation: event.target.checked })} /> Require update confirmation</label></div>
          <div className="field"><label><input type="checkbox" checked={settings.notifications} onChange={(event) => setSettings({ ...settings, notifications: event.target.checked })} /> Enable notifications</label></div>
          <div className="field">
            <label htmlFor="retention">Retention (days)</label>
            <input id="retention" className="input" type="number" min="1" max="3650" value={settings.retentionDays} onChange={(event) => setSettings({ ...settings, retentionDays: Number(event.target.value) })} />
          </div>
          <button className="btn btn-primary" type="button" onClick={saveSettings}>Save settings</button>
        </section>
      )}
      {pairingOpen && (
        <div className="dialog-backdrop" role="presentation">
          <div className="dialog pairing-dialog" role="dialog" aria-modal="true" aria-labelledby="pairing-dialog-title">
            <div className="dialog-title-row">
              <div><h2 id="pairing-dialog-title">{pairing ? "Device pairing code" : "Pair New Device"}</h2><p className="subtle">Create a one-time code to connect an UpdatePilot Windows Agent.</p></div>
              <button className="icon-btn" type="button" aria-label="Close pairing dialog" onClick={() => setPairingOpen(false)}>×</button>
            </div>
            {!pairing ? (
              <>
                <div className="field"><label htmlFor="pair-device-name">Device name</label><input id="pair-device-name" className="input" value={deviceName} maxLength={100} onChange={(event) => setDeviceName(event.target.value)} /></div>
                <div className="field"><label htmlFor="pair-os-version">Operating system</label><input id="pair-os-version" className="input" value={osVersion} onChange={(event) => setOsVersion(event.target.value)} /></div>
                {error && <div className="error" role="alert">{error}</div>}
                <div className="dialog-actions"><button className="btn" type="button" onClick={() => setPairingOpen(false)}>Cancel</button><button className="btn btn-primary" type="button" disabled={pairingLoading || !deviceName.trim()} onClick={() => void generatePairingCode()}><Plus size={16}/>{pairingLoading ? "Generating…" : "Generate code"}</button></div>
              </>
            ) : (
              <>
                <div className="pairing-modal-code"><span className="subtle">One-time pairing code</span><code>{pairing.pairingCode}</code><button className="btn" type="button" onClick={() => void copyPairingCode()}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? "Copied" : "Copy code"}</button></div>
                <p className="pairing-expiry">{pairing.expiresAt ? `Expires in 15 minutes, at ${new Date(pairing.expiresAt).toLocaleString()}.` : "Expires in 15 minutes."} Keep this code private; it is used only by the local agent.</p>
                {error && <div className="error" role="alert">{error}</div>}
                <div className="pairing-instructions"><strong>Finish setup</strong><ol><li>Download and run the Windows agent on <b>{deviceName}</b>.</li><li>Wait for the agent window to ask for a pairing code.</li><li>Enter the one-time pairing code shown above.</li><li>Wait for the device to connect, then run its first inventory scan.</li></ol><a className="btn btn-primary" href="/downloads/UpdatePilot-Agent.exe" download="UpdatePilot-Agent.exe"><Download size={16}/> Download Windows Agent v0.3.1</a></div>
                <div className="dialog-actions"><button className="btn" type="button" onClick={() => { setPairing(null); setCopied(false); }}>Generate another</button><button className="btn btn-primary" type="button" onClick={() => setPairingOpen(false)}>Done</button></div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
