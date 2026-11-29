import fs from "node:fs";
import path from "node:path";

export function loadConfig() {
  const configPath = process.env.UPDATEPILOT_AGENT_CONFIG || path.join(process.cwd(), "agent.json");
  if (!fs.existsSync(configPath)) return null;
  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

export function saveConfig(config) {
  const configPath = process.env.UPDATEPILOT_AGENT_CONFIG || path.join(process.cwd(), "agent.json");
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
  return configPath;
}
