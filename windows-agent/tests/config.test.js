import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig, saveConfig } from "../src/config.js";

test("agent config is saved persistently under the Windows app data directory", () => {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), "updatepilot-agent-"));
  const previousAppData = process.env.APPDATA;
  const previousConfigPath = process.env.UPDATEPILOT_AGENT_CONFIG;

  try {
    process.env.APPDATA = appData;
    delete process.env.UPDATEPILOT_AGENT_CONFIG;

    const config = { deviceId: "device-test", pairingSecret: "secret-test" };
    saveConfig(config);

    const configPath = path.join(appData, "UpdatePilot", "config.json");
    assert.deepEqual(loadConfig(), config);
    assert.equal(fs.existsSync(configPath), true);
  } finally {
    if (previousAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previousAppData;
    if (previousConfigPath === undefined) delete process.env.UPDATEPILOT_AGENT_CONFIG;
    else process.env.UPDATEPILOT_AGENT_CONFIG = previousConfigPath;
    fs.rmSync(appData, { recursive: true, force: true });
  }
});
