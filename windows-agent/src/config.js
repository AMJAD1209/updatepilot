import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const protectScript = `
$ErrorActionPreference = 'Stop'
$encoded = [Console]::In.ReadToEnd().Trim()
$plain = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
$secure = ConvertTo-SecureString -String $plain -AsPlainText -Force
ConvertFrom-SecureString -SecureString $secure
`;

const unprotectScript = `
$ErrorActionPreference = 'Stop'
$encoded = [Console]::In.ReadToEnd().Trim()
$protected = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
$secure = ConvertTo-SecureString -String $protected
$handle = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($handle))
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($handle)
}
`;

function getConfigPath() {
  return path.join(process.env.APPDATA || os.homedir(), "UpdatePilot", "credentials.dat");
}

function getLegacyConfigPath() {
  return path.join(process.env.APPDATA || os.homedir(), "UpdatePilot", "config.json");
}

function runPowerShell(script, input) {
  if (process.platform !== "win32") throw new Error("Windows DPAPI is only available on Windows.");
  return execFileSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], {
    input,
    encoding: "utf8",
    timeout: 15000,
    windowsHide: true
  }).trim();
}

function protect(value) {
  const encoded = Buffer.from(JSON.stringify(value), "utf8").toString("base64");
  return runPowerShell(protectScript, `${encoded}\n`);
}

function unprotect(value) {
  const encoded = Buffer.from(value.trim(), "utf8").toString("base64");
  const json = runPowerShell(unprotectScript, `${encoded}\n`);
  return JSON.parse(json);
}

export function loadConfig() {
  const configPath = getConfigPath();
  if (fs.existsSync(configPath)) return unprotect(fs.readFileSync(configPath, "utf8"));

  const legacyConfigPath = getLegacyConfigPath();
  if (!fs.existsSync(legacyConfigPath)) return null;
  const legacyConfig = JSON.parse(fs.readFileSync(legacyConfigPath, "utf8"));
  if (typeof legacyConfig.deviceId !== "string" || typeof legacyConfig.pairingSecret !== "string") {
    throw new Error("Legacy agent credentials are invalid.");
  }
  saveConfig(legacyConfig);
  fs.unlinkSync(legacyConfigPath);
  return legacyConfig;
}

export function saveConfig(config) {
  const configPath = getConfigPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, `${protect(config)}\n`, { mode: 0o600 });
  return configPath;
}
