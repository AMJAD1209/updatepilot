import fs from "node:fs";
import path from "node:path";

function getConfigPath() {
  if (process.env.UPDATEPILOT_AGENT_CONFIG) return process.env.UPDATEPILOT_AGENT_CONFIG;
  if (process.env.APPDATA) return path.join(process.env.APPDATA, "UpdatePilot", "config.json");
  if (process.pkg) return path.join(path.dirname(process.execPath), "config.json");
  return path.join(process.cwd(), "agent.json");
}

export function loadConfig() {
  const configPath = getConfigPath();
  if (!fs.existsSync(configPath)) return null;
  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

export function saveConfig(config) {
  const configPath = getConfigPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
  return configPath;
}
