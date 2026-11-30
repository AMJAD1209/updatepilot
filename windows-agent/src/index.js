import os from "node:os";
import { createInterface } from "node:readline/promises";
import { loadConfig, saveConfig } from "./config.js";
import { getInstalledApplications } from "./scanners/inventory.js";
import { matchAndDetect, executeUpdate } from "./updaters/winget.js";

const backendUrl = process.env.UPDATEPILOT_API_URL || "https://updatepilot-production.up.railway.app";
let config;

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

async function pair(force = false) {
  if (!force && config?.deviceId && config?.pairingSecret) return;
  const codeFlagIndex = process.argv.findIndex((argument) => argument === "--code" || argument === "--pairing-code");
  const codeFlag = codeFlagIndex === -1 ? undefined : process.argv[codeFlagIndex + 1];
  const codeEqualsFlag = process.argv.find((argument) => argument.startsWith("--code=") || argument.startsWith("--pairing-code="));
  const pairingCode = (process.env.AGENT_PAIRING_CODE || codeFlag || codeEqualsFlag?.slice(codeEqualsFlag.indexOf("=") + 1) || "").trim()
    || await promptForPairingCode();
  const response = await fetch(`${backendUrl}/api/v1/agent/pair`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pairingCode, name: os.hostname(), osVersion: `${process.platform} ${os.release()}`, agentVersion: "0.3.1" }) });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || "Pairing failed");
  config = {
    deviceId: body.data.deviceId,
    pairingSecret: body.data.pairingSecret,
    deviceName: os.hostname(),
    pairedAt: new Date().toISOString()
  };
  saveConfig(config);
  console.log(`[UpdatePilot] Paired device ${config.deviceId} (${config.deviceName}).`);
}

async function promptForPairingCode() {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const pairingCode = (await prompt.question("Enter Pairing Code (from UpdatePilot Web Dashboard): ")).trim();
    if (!pairingCode) throw new Error("A pairing code is required.");
    return pairingCode;
  } finally {
    prompt.close();
  }
}

function waitForRePairKey() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    console.log("[UpdatePilot] Interactive re-pair prompt unavailable; starting daemon.");
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const wasRaw = Boolean(process.stdin.isRaw);
    const wasPaused = process.stdin.isPaused();
    let timer;
    const finish = (shouldRePair) => {
      clearTimeout(timer);
      process.stdin.off("data", onData);
      process.stdin.setRawMode(wasRaw);
      if (wasPaused) process.stdin.pause();
      else process.stdin.resume();
      process.stdout.write("\n");
      resolve(shouldRePair);
    };
    const onData = (key) => {
      if (key.toString("utf8").toLowerCase() === "r") finish(true);
    };

    process.stdout.write("Press [R] within 5 seconds to re-pair to a new account, or wait to start daemon...");
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", onData);
    timer = setTimeout(() => finish(false), 5000);
  });
}

async function runScan(jobId) {
  console.log(`[UpdatePilot] Starting WinGet scan job ${jobId}.`);
  try {
    await request(`/agent/${config.deviceId}/scans/${jobId}`, { method: "POST", body: JSON.stringify({ state: "running" }) });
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
    let afterVersion;
    let verification = "pending";
    try {
      const installed = await getInstalledApplications();
      const applications = (await matchAndDetect(installed)).map(formatScanApplication);
      await request(`/agent/${config.deviceId}/inventory`, { method: "POST", body: JSON.stringify({ applications }) });
      const found = applications.find((app) => app.packageId?.toLowerCase() === job.packageId.toLowerCase());
      afterVersion = found?.installedVersion;
      verification = afterVersion === job.targetVersion ? "verified" : "failed";
      console.log(`[UpdatePilot] Inventory synchronized after upgrade job ${job.id}.`);
    } catch (syncError) {
      console.error(`[UpdatePilot] Inventory sync after upgrade job ${job.id} failed: ${syncError instanceof Error ? syncError.message : "Unknown inventory error"}`);
    }
    await request(`/agent/${config.deviceId}/jobs/${job.id}/result`, { method: "POST", body: JSON.stringify({ state: "completed", exitCode: 0, afterVersion, verification, diagnostic: { stdout: String(result.stdout).slice(0, 4000), stderr: String(result.stderr).slice(0, 4000) } }) });
    console.log(`[UpdatePilot] Upgrade job ${job.id} completed.`);
  } catch (error) {
    const stdout = String(error && typeof error === "object" && "stdout" in error ? error.stdout : "");
    const stderr = String(error && typeof error === "object" && "stderr" in error ? error.stderr : "");
    const exitCode = error && typeof error === "object" && Number.isInteger(error.code) ? error.code : undefined;
    const message = error instanceof Error ? error.message : "Unknown update failure";
    console.info(`[WinGet] stdout:\n${stdout}`);
    console.error(`[WinGet] stderr:\n${stderr}`);
    const failureReason = `WinGet update failed${exitCode === undefined ? "" : ` with exit code ${exitCode}`}: ${stderr.trim() || message}`;
    console.error(`[UpdatePilot] Upgrade job ${job.id} failed: ${failureReason}`);
    await request(`/agent/${config.deviceId}/jobs/${job.id}/result`, { method: "POST", body: JSON.stringify({ state: "failed", exitCode, verification: "failed", errorSummary: failureReason.slice(0, 1000), diagnostic: { stdout: stdout.slice(0, 4000), stderr: stderr.slice(0, 4000) } }) });
  }
}

async function main() {
  console.log("UpdatePilot Windows Agent v0.3.1");
  config = loadConfig();
  const paired = Boolean(config?.deviceId && config?.pairingSecret);
  console.log(`Status: ${paired ? "Paired" : "Unpaired"}`);
  console.log(`Device: ${config?.deviceName || os.hostname()}`);
  console.log(`Target API: ${backendUrl}`);
  console.log(`Paired At: ${paired ? config?.pairedAt || "Unknown" : "Not paired"}`);

  if (paired) {
    if (await waitForRePairKey()) {
      console.log("[UpdatePilot] Re-pairing requested.");
      await pair(true);
    }
  } else {
    await pair();
  }

  let pollCycle = 0;
  while (true) {
    pollCycle += 1;
    console.log(`[UpdatePilot] Poll cycle ${pollCycle} started.`);
    try {
      const heartbeat = await request(`/agent/${config.deviceId}/heartbeat`, { method: "POST", body: JSON.stringify({ agentVersion: "0.3.1", hostname: os.hostname() }) });
      const pendingJobs = heartbeat.pendingJobs || [];
      console.log(`[UpdatePilot] Poll cycle ${pollCycle}: ${pendingJobs.length} pending job(s).`);
      for (const job of pendingJobs) {
        if (job.kind === "scan") await runScan(job.id);
        if (job.kind === "upgrade" || job.kind === "update") await runUpdate(job);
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
