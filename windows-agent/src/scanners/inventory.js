import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

function isProgressLine(line) {
  return /^\s*[-\\/|]\s*$/.test(line);
}

function parseRow(line, columns) {
  const cells = columns.map((column, index) => line.slice(column.start, columns[index + 1]?.start).trim());
  const values = Object.fromEntries(columns.map((column, index) => [column.name.toLowerCase(), cells[index]]));
  const displayName = values.name;
  const packageId = values.id;
  const installedVersion = values.version;
  if (!displayName || !packageId || !installedVersion || /^[-─━]+$/.test(displayName)) return null;
  return {
    displayName,
    packageId,
    installedVersion,
    source: values.source || "winget",
    matchStatus: "matched"
  };
}

export function parseWingetListOutput(output) {
  const lines = String(output)
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim() && !isProgressLine(line));
  const headerIndex = lines.findIndex((line) => {
    const labels = line.match(/\S+/g)?.map((label) => label.toLowerCase()) ?? [];
    return labels.includes("name") && labels.includes("id") && labels.includes("version");
  });

  if (headerIndex < 0) return [];
  const header = lines[headerIndex];
  const columns = [...header.matchAll(/\S+/g)].map((match) => ({
    name: match[0],
    start: match.index ?? 0
  }));
  const rows = [];
  let separatorSeen = false;

  for (const line of lines.slice(headerIndex + 1)) {
    if (/^[\s\-─━═]+$/.test(line)) {
      separatorSeen = true;
      continue;
    }
    if (!separatorSeen || isProgressLine(line)) continue;
    const row = parseRow(line, columns);
    if (row) rows.push(row);
  }

  return rows;
}

async function getRegistryApplications() {
  const script = `
$ErrorActionPreference='SilentlyContinue'
$paths=@(
'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$seen=@{}
$paths | ForEach-Object {
 Get-ItemProperty $_ | Where-Object { $_.DisplayName } | ForEach-Object {
  $key=$_.DisplayName+'|'+($_.DisplayVersion)
  if(-not $seen.ContainsKey($key)){ $seen[$key]=$true
   [PSCustomObject]@{displayName=$_.DisplayName;publisher=$_.Publisher;installedVersion=$_.DisplayVersion} | ConvertTo-Json -Compress
  }
 }
}
`;
  const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true, timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  return stdout.split(/\r\n|\n|\r/).filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean);
}

export async function getInstalledApplications() {
  if (process.platform !== "win32") throw new Error("UpdatePilot agent inventory requires Windows.");

  let registryApplications = [];
  try {
    registryApplications = await getRegistryApplications();
  } catch (error) {
    console.warn(`[UpdatePilot] Registry inventory failed: ${error instanceof Error ? error.message : "Unknown registry error"}`);
  }
  let wingetApplications = [];
  try {
    const { stdout } = await execFileAsync("winget.exe", ["list", "--accept-source-agreements", "--disable-interactivity"], { windowsHide: true, timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
    wingetApplications = parseWingetListOutput(stdout);
  } catch (error) {
    const output = error && typeof error === "object" && "stdout" in error ? String(error.stdout) : "";
    wingetApplications = parseWingetListOutput(output);
    console.warn(`[UpdatePilot] WinGet list failed; using registry inventory: ${error instanceof Error ? error.message : "Unknown WinGet error"}`);
  }

  const applications = [...registryApplications];
  for (const wingetApp of wingetApplications) {
    const existing = applications.find((app) => app.displayName.toLowerCase() === wingetApp.displayName.toLowerCase());
    if (existing) {
      existing.packageId = wingetApp.packageId;
      existing.source = wingetApp.source;
      if (!existing.installedVersion) existing.installedVersion = wingetApp.installedVersion;
    } else {
      applications.push(wingetApp);
    }
  }
  return applications;
}
