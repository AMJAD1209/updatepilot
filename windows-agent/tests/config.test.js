import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadConfig, saveConfig } from "../src/config.js";

test("agent credentials are DPAPI-protected under the Windows app data directory", { skip: process.platform !== "win32" }, () => {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), "updatepilot-agent-"));
  const previousAppData = process.env.APPDATA;
  const previousConfigPath = process.env.UPDATEPILOT_AGENT_CONFIG;

  try {
    process.env.APPDATA = appData;
    delete process.env.UPDATEPILOT_AGENT_CONFIG;

    const config = { deviceId: "device-test", pairingSecret: "secret-test" };
    saveConfig(config);

    const configPath = path.join(appData, "UpdatePilot", "credentials.dat");
    assert.deepEqual(loadConfig(), config);
    assert.equal(fs.readFileSync(configPath, "utf8").includes(config.pairingSecret), false);
    assert.equal(fs.existsSync(configPath), true);
  } finally {
    if (previousAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previousAppData;
    if (previousConfigPath === undefined) delete process.env.UPDATEPILOT_AGENT_CONFIG;
    else process.env.UPDATEPILOT_AGENT_CONFIG = previousConfigPath;
    fs.rmSync(appData, { recursive: true, force: true });
  }
});

test("legacy plaintext credentials are migrated to DPAPI storage", { skip: process.platform !== "win32" }, () => {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), "updatepilot-agent-"));
  const previousAppData = process.env.APPDATA;
  const previousConfigPath = process.env.UPDATEPILOT_AGENT_CONFIG;
  const legacyConfig = { deviceId: "legacy-device", pairingSecret: "legacy-secret" };

  try {
    process.env.APPDATA = appData;
    delete process.env.UPDATEPILOT_AGENT_CONFIG;
    const configDirectory = path.join(appData, "UpdatePilot");
    const legacyPath = path.join(configDirectory, "config.json");
    fs.mkdirSync(configDirectory, { recursive: true });
    fs.writeFileSync(legacyPath, JSON.stringify(legacyConfig));

    assert.deepEqual(loadConfig(), legacyConfig);
    assert.equal(fs.existsSync(legacyPath), false);
    assert.equal(fs.existsSync(path.join(configDirectory, "credentials.dat")), true);
  } finally {
    if (previousAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previousAppData;
    if (previousConfigPath === undefined) delete process.env.UPDATEPILOT_AGENT_CONFIG;
    else process.env.UPDATEPILOT_AGENT_CONFIG = previousConfigPath;
    fs.rmSync(appData, { recursive: true, force: true });
  }
});
