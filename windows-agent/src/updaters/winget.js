import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { semverCompare } from "../utils/version.js";

const execFileAsync = promisify(execFile);
export function validatePackageId(packageId) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*(?:\.[A-Za-z0-9][A-Za-z0-9._-]*)+$/.test(packageId)) return false;
  return !/\.(exe|com|bat|cmd|ps1|msi)$/i.test(packageId);
}

export function parseUpgradeOutput(output) {
  const packages = new Map();
  for (const line of String(output).split(/\r\n|\n|\r/)) {
    const parts = line.trim().split(/\s{2,}|\t+/).map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 4 && !/^Name\b/i.test(parts[0])) {
      packages.set(parts[0].toLowerCase(), {
        packageId: parts[1],
        installedVersion: parts[2],
        availableVersion: parts[3]
      });
    }
  }
  return packages;
}

export async function matchAndDetect(applications) {
  let wingetOutput = "";
  try {
    const result = await execFileAsync("winget.exe", ["upgrade", "--include-unknown", "--accept-source-agreements", "--disable-interactivity"], { windowsHide: true, timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
    wingetOutput = result.stdout;
  } catch (error) {
    console.warn(`[UpdatePilot] WinGet upgrade inventory failed: ${error instanceof Error ? error.message : "Unknown WinGet error"}`);
    return applications.map((app) => ({ ...app, matchStatus: "unknown", availableVersion: undefined }));
  }
  const packages = parseUpgradeOutput(wingetOutput);
  return applications.map((app) => {
    const match = packages.get(app.displayName.toLowerCase());
    if (match && validatePackageId(match.packageId)) {
      return { ...app, packageId: match.packageId, source: "winget", availableVersion: match.availableVersion, matchStatus: semverCompare(app.installedVersion, match.availableVersion) < 0 ? "matched" : "matched", release: { version: match.availableVersion, source: "WinGet", fetchedAt: new Date().toISOString() } };
    }
    return { ...app, matchStatus: "unmatched" };
  });
}

export function buildUpgradeArgs(packageId, targetVersion, installedVersion) {
  if (!validatePackageId(packageId)) throw new Error("Package ID failed allowlist validation.");
  const args = ["upgrade", "--id", packageId, "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"];
  if (targetVersion && targetVersion !== installedVersion) {
    if (!/^[A-Za-z0-9][A-Za-z0-9.+:_~-]{0,99}$/.test(targetVersion) || /^(unknown|latest)$/i.test(targetVersion)) {
      throw new Error("Target version is not a valid specific release.");
    }
    args.push("--version", targetVersion);
  }
  return args;
}

export async function executeUpdate(packageId, targetVersion, installedVersion) {
  return execFileAsync("winget.exe", buildUpgradeArgs(packageId, targetVersion, installedVersion), { windowsHide: true, timeout: 900000, maxBuffer: 16 * 1024 * 1024 });
}
