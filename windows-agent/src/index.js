import os from "node:os";
import { createInterface } from "node:readline/promises";
import { loadConfig, saveConfig } from "./config.js";
import { getInstalledApplications } from "./scanners/inventory.js";
import { matchAndDetect, executeUpdate } from "./updaters/winget.js";

const backendUrl = process.env.UPDATEPILOT_API_URL || process.env.API_URL || process.env.AGENT_BACKEND_URL || "https://updatepilot-production.up.railway.app";
let config = loadConfig();

function formatScanApplication(app) {
  const optionalString = (value) => typeof value === "string" ? value.trim() : undefined;
  const release = app.release && {
    version: optionalString(app.release.version),
    releaseDate: optionalString(app.release.releaseDate),
    changelogUrl: optionalString(app.release.changelogUrl),
    publisherUrl: optionalString(app.release.publisherUrl),
    source: optionalString(app.release.source)
  };
  return {
    displayName: optionalString(app.displayName) || "",
    publisher: optionalString(app.publisher),
    installedVersion: optionalString(app.installedVersion),
    packageId: optionalString(app.packageId),
    source: optionalString(app.source),
    availableVersion: optionalString(app.availableVersion),
    matchStatus: app.matchStatus,
    release: release ? Object.fromEntries(Object.entries(release).filter(([, value]) => value !== undefined)) : undefined
  };
}

async function request(path, init = {}) {
  const response = await fetch(`${backendUrl}/api/v1${path}`, { ...init, headers: { "Content-Type": "application/json", "x-agent-device": config?.deviceId, "x-agent-secret": config?.pairingSecret, ...init.headers } });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || `Agent API request failed (${response.status})`);
  return body.data;
}

async function pair() {
  if (config?.deviceId && config?.pairingSecret) return;
  const codeFlagIndex = process.argv.findIndex((argument) => argument === "--code" || argument === "--pairing-code");
  const codeFlag = codeFlagIndex === -1 ? undefined : process.argv[codeFlagIndex + 1];
  const codeEqualsFlag = process.argv.find((argument) => argument.startsWith("--code=") || argument.startsWith("--pairing-code="));
  const pairingCode = (process.env.AGENT_PAIRING_CODE || codeFlag || codeEqualsFlag?.slice(codeEqualsFlag.indexOf("=") + 1) || "").trim()
    || await promptForPairingCode();
  const response = await fetch(`${backendUrl}/api/v1/agent/pair`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pairingCode, name: os.hostname(), osVersion: `${process.platform} ${os.release()}`, agentVersion: "0.1.0" }) });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || "Pairing failed");
  config = { deviceId: body.data.deviceId, pairingSecret: body.data.pairingSecret };
  saveConfig(config);
  console.log(`[UpdatePilot] Paired device ${config.deviceId} (${os.hostname()}).`);
}

async function promptForPairingCode() {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const pairingCode = (await prompt.question("Enter Pairing Code from UpdatePilot Dashboard: ")).trim();
    if (!pairingCode) throw new Error("A pairing code is required.");
    return pairingCode;
  } finally {
    prompt.close();
  }
}

async function runScan(jobId) {
  console.log(`[UpdatePilot] Starting WinGet scan job ${jobId}.`);
  await request(`/agent/${config.deviceId}/scans/${jobId}`, { method: "POST", body: JSON.stringify({ state: "running" }) });
  try {
    const installed = await getInstalledApplications();
    const applications = (await matchAndDetect(installed)).map(formatScanApplication);
    console.info(`[UpdatePilot] Parsed ${applications.length} applications; submitting scan.`);
    await request(`/agent/${config.deviceId}/scans/${jobId}`, { method: "POST", body: JSON.stringify({ state: "completed", applications }) });
    console.log(`[UpdatePilot] WinGet scan job ${jobId} completed.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown scan failure";
    console.error(`[UpdatePilot] WinGet scan job ${jobId} failed: ${message}`);
    await request(`/agent/${config.deviceId}/scans/${jobId}`, { method: "POST", body: JSON.stringify({ state: "failed", errorSummary: error instanceof Error ? error.message : "Unknown scan failure" }) });
  }
}

async function runUpdate(job) {
  console.log(`[UpdatePilot] Starting update job ${job.id} for ${job.packageId}.`);
  await request(`/agent/${config.deviceId}/jobs/${job.id}/result`, { method: "POST", body: JSON.stringify({ state: "running" }) });
  try {
    const result = await executeUpdate(job.packageId, job.targetVersion, job.beforeVersion);
    console.info(`[WinGet] stdout:\n${String(result.stdout)}`);
    console.info(`[WinGet] stderr:\n${String(result.stderr)}`);
    let afterVersion = null;
    const applications = await getInstalledApplications();
    const found = applications.find((app) => app.displayName?.toLowerCase().includes(job.packageId.split(".").pop()?.toLowerCase() || "\u0000"));
    if (found?.installedVersion) afterVersion = found.installedVersion;
    const verified = afterVersion === job.targetVersion;
    await request(`/agent/${config.deviceId}/jobs/${job.id}/result`, { method: "POST", body: JSON.stringify({ state: "completed", exitCode: result.stdout ? 0 : 0, afterVersion: afterVersion || undefined, verification: verified ? "verified" : "failed", diagnostic: { stdout: String(result.stdout).slice(0, 4000), stderr: String(result.stderr).slice(0, 4000) } }) });
    console.log(`[UpdatePilot] Update job ${job.id} completed.`);
  } catch (error) {
    const stdout = String(error && typeof error === "object" && "stdout" in error ? error.stdout : "");
    const stderr = String(error && typeof error === "object" && "stderr" in error ? error.stderr : "");
    const exitCode = error && typeof error === "object" && Number.isInteger(error.code) ? error.code : undefined;
    const message = error instanceof Error ? error.message : "Unknown update failure";
    console.info(`[WinGet] stdout:\n${stdout}`);
    console.error(`[WinGet] stderr:\n${stderr}`);
    const failureReason = `WinGet update failed${exitCode === undefined ? "" : ` with exit code ${exitCode}`}: ${stderr.trim() || message}`;
    console.error(`[UpdatePilot] Update job ${job.id} failed: ${failureReason}`);
    await request(`/agent/${config.deviceId}/jobs/${job.id}/result`, { method: "POST", body: JSON.stringify({ state: "failed", exitCode, verification: "failed", errorSummary: failureReason.slice(0, 1000), diagnostic: { stdout: stdout.slice(0, 4000), stderr: stderr.slice(0, 4000) } }) });
  }
}

async function main() {
  console.log("=== UpdatePilot Windows Agent ===");
  console.log("Backend:", backendUrl);
  await pair();
  let pollCycle = 0;
  while (true) {
    pollCycle += 1;
    console.log(`[UpdatePilot] Poll cycle ${pollCycle} started.`);
    try {
      const heartbeat = await request(`/agent/${config.deviceId}/heartbeat`, { method: "POST", body: JSON.stringify({ agentVersion: "0.1.0", hostname: os.hostname() }) });
      const pendingJobs = heartbeat.pendingJobs || [];
      console.log(`[UpdatePilot] Poll cycle ${pollCycle}: ${pendingJobs.length} pending job(s).`);
      for (const job of pendingJobs) {
        if (job.kind === "scan") await runScan(job.id);
        if (job.kind === "update") await runUpdate(job);
      }
    } catch (error) {
      console.error(`[UpdatePilot] Poll cycle ${pollCycle} failed; retrying: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.AGENT_POLL_INTERVAL_MS || 10000)));
  }
}

main().catch((error) => {
  console.error(`[UpdatePilot] ${error instanceof Error ? error.message : "Agent failed to start."}`);
  process.exitCode = 1;
});
