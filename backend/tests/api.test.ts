import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/server.js";
import { store } from "../src/store.js";

describe("UpdatePilot API", () => {
  let token = "";

  beforeAll(async () => {
    const response = await request(app).post("/api/v1/auth/register").send({ email: "test@updatepilot.local", password: "long-test-password-123" });
    token = response.body.data.token;
  });

  it("requires authentication for protected routes", async () => {
    const response = await request(app).get("/api/v1/dashboard");
    expect(response.status).toBe(401);
  });

  it("allows credentialed CORS preflight requests from the frontend", async () => {
    const response = await request(app)
      .options("/api/v1/auth/login")
      .set("Origin", "https://dashboard.updatepilot.example")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type,authorization");
    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("https://dashboard.updatepilot.example");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("returns empty dashboard data for a new user", async () => {
    const response = await request(app).get("/api/v1/dashboard").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body.data.totalApplications).toBe(0);
  });

  it("pairs a device and records an owned device", async () => {
    const response = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Test PC", osVersion: "Windows 11", agentVersion: "0.1.0" });
    expect(response.status).toBe(201);
    expect(response.body.data.pairingSecret).toBeTruthy();
  });

  it("accepts agent scan submissions and returns apps for the device owner", async () => {
    const pairing = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Scan Test PC" });
    const agent = await request(app).post("/api/v1/agent/pair").send({ pairingCode: pairing.body.data.pairingCode, name: "Scan Test PC" });
    expect(agent.status).toBe(200);
    const deviceId = agent.body.data.deviceId;
    const scan = await request(app).post(`/api/v1/devices/${deviceId}/scans`).set("Authorization", `Bearer ${token}`).send({});
    const headers = { "x-agent-device": deviceId, "x-agent-secret": agent.body.data.pairingSecret };
    const scannedApplications = Array.from({ length: 496 }, (_, index) => ({
      displayName: `Scanned App ${index + 1}`,
      publisher: index % 2 ? "" : null,
      installedVersion: "1.0",
      packageId: null,
      source: index % 3 ? null : "",
      availableVersion: null,
      matchStatus: "unmatched"
    }));
    const completed = await request(app).post(`/api/v1/agent/${deviceId}/scans/${scan.body.data.id}`).set(headers).send({
      state: "completed",
      applications: scannedApplications
    });
    expect(completed.status).toBe(200);
    const inventory = await request(app).get("/api/v1/applications").set("Authorization", `Bearer ${token}`);
    expect(inventory.body.data.pagination.total).toBe(496);
    expect(inventory.body.data.items).toEqual(expect.arrayContaining([expect.objectContaining({ displayName: "Scanned App 1", deviceId })]));
  });

  it("creates update jobs with the available version as the target", async () => {
    const pairing = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Update Test PC" });
    const applicationId = store.id("app");
    store.applications.push({
      id: applicationId,
      deviceId: pairing.body.data.id,
      displayName: "Git",
      installedVersion: "2.56.0.3",
      packageId: "Git.Git",
      source: "winget",
      availableVersion: "2.56.1",
      matchStatus: "matched",
      updatedAt: store.now()
    });

    const preview = await request(app).post(`/api/v1/updates/${applicationId}/preview`).set("Authorization", `Bearer ${token}`);
    expect(preview.body.data.targetVersion).toBe("2.56.1");
    const execution = await request(app).post(`/api/v1/updates/${applicationId}/execute`).set("Authorization", `Bearer ${token}`).send({ targetVersion: preview.body.data.targetVersion, confirmed: true });
    expect(execution.status).toBe(202);
    expect(execution.body.data.targetVersion).toBe("2.56.1");
    expect(execution.body.data.beforeVersion).toBe("2.56.0.3");
  });

  it("rejects unsupported update packages", async () => {
    store.applications.push({ id: "app_unknown", deviceId: "missing", displayName: "Unknown App", matchStatus: "unknown", updatedAt: store.now() });
    const response = await request(app).post("/api/v1/updates/app_unknown/preview").set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(404);
  });

  it("generates expiring UpdatePilot pairing codes", async () => {
    const response = await request(app).post("/api/v1/agents/pairing-codes").set("Authorization", `Bearer ${token}`).send({ name: "Formatted PC" });
    expect(response.status).toBe(201);
    expect(response.body.data.pairingCode).toMatch(/^UPDT-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(Date.parse(response.body.data.expiresAt)).toBeGreaterThan(Date.now());
    expect(response.body.data).not.toHaveProperty("pairingSecret");
    const another = await request(app).post("/api/v1/agents/pairing-codes").set("Authorization", `Bearer ${token}`).send({ name: "Another PC" });
    expect(another.body.data.pairingCode).not.toBe(response.body.data.pairingCode);
    const auditEvent = store.audit.find((event) => event.deviceId === response.body.data.id);
    expect(auditEvent).not.toHaveProperty("target");
    expect(JSON.stringify(auditEvent)).not.toContain(response.body.data.pairingCode);
    const history = await request(app).get("/api/v1/history").set("Authorization", `Bearer ${token}`);
    expect(history.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "audit", eventType: "pairing_code.created", deviceId: response.body.data.id })
    ]));
  });

  it("accepts legacy raw hex pairing codes", async () => {
    const code = "abcdef0123456789abcdef0123456789";
    const pairing = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Legacy PC", pairingCode: code });
    expect(pairing.status).toBe(201);
    const agent = await request(app).post("/api/v1/agent/pair").send({ pairingCode: code, name: "Legacy PC" });
    expect(agent.status).toBe(200);
  });

  it("reports heartbeat status and replaces upgrade inventory", async () => {
    const pairing = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Inventory PC" });
    const agent = await request(app).post("/api/v1/agent/pair").send({ pairingCode: pairing.body.data.pairingCode, name: "Inventory PC" });
    const headers = { "x-agent-device": agent.body.data.deviceId, "x-agent-secret": agent.body.data.pairingSecret };
    const heartbeat = await request(app).post(`/api/v1/agent/${agent.body.data.deviceId}/heartbeat`).set(headers).send({ agentVersion: "0.3.0" });
    expect(heartbeat.status).toBe(200);
    expect(heartbeat.body.data.pendingJobs).toEqual(expect.any(Array));
    const inventory = await request(app).post(`/api/v1/agent/${agent.body.data.deviceId}/inventory`).set(headers).send({
      applications: [{ displayName: "Git", packageId: "Git.Git", installedVersion: "2.56.1", matchStatus: "matched", availableVersion: "2.56.1" }]
    });
    expect(inventory.status).toBe(200);
    expect(inventory.body.data.applicationCount).toBe(1);
  });

  it("queues upgrades by package ID and exposes overview metrics", async () => {
    const pairing = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Upgrade PC" });
    const appId = store.id("app");
    store.applications.push({
      id: appId, deviceId: pairing.body.data.id, displayName: "Git",
      packageId: "Git.Git", installedVersion: "2.56.0", availableVersion: "2.56.1",
      matchStatus: "matched", updatedAt: store.now()
    });
    store.applications.push({
      id: `${appId}_unmatched`, deviceId: pairing.body.data.id, displayName: "Unmatched App",
      matchStatus: "unmatched", updatedAt: store.now()
    });
    store.jobs.push({
      id: store.id("legacy-update"), kind: "update", deviceId: pairing.body.data.id,
      state: "awaiting_agent", createdAt: store.now()
    });
    const upgrade = await request(app).post("/api/v1/updates/upgrade").set("Authorization", `Bearer ${token}`).send({ applicationId: appId });
    expect(upgrade.status).toBe(202);
    expect(upgrade.body.data.kind).toBe("upgrade");
    expect(upgrade.body.data.packageId).toBe("Git.Git");
    expect(upgrade.body.data.applicationId).toBe(appId);
    const availableApplications = await request(app).get("/api/v1/applications?status=updates").set("Authorization", `Bearer ${token}`);
    expect(availableApplications.body.data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: appId })]));
    const mismatchedPackage = await request(app).post("/api/v1/updates/upgrade").set("Authorization", `Bearer ${token}`).send({ applicationId: appId, packageId: "Other.Package" });
    expect(mismatchedPackage.status).toBe(409);
    const overview = await request(app).get("/api/v1/overview").set("Authorization", `Bearer ${token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.api.version).toBe("1.0.0");
    expect(overview.body.data.devices.total).toBeGreaterThanOrEqual(1);
    expect(overview.body.data.applications.unmatched).toBeGreaterThanOrEqual(1);
    expect(overview.body.data.updates.queued).toBeGreaterThanOrEqual(2);
  });

  it("binds agent credentials to the route device ID on every device-scoped route", async () => {
    const firstPairing = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Credential Owner" });
    const firstAgent = await request(app).post("/api/v1/agent/pair").send({ pairingCode: firstPairing.body.data.pairingCode, name: "Credential Owner" });
    const secondPairing = await request(app).post("/api/v1/devices/pair").set("Authorization", `Bearer ${token}`).send({ name: "Different Device" });
    const secondAgent = await request(app).post("/api/v1/agent/pair").send({ pairingCode: secondPairing.body.data.pairingCode, name: "Different Device" });
    const headers = { "x-agent-device": firstAgent.body.data.deviceId, "x-agent-secret": firstAgent.body.data.pairingSecret };
    const target = secondAgent.body.data.deviceId;
    const paths = [
      `/api/v1/agent/${target}/heartbeat`,
      `/api/v1/agent/${target}/jobs/poll`,
      `/api/v1/agent/${target}/scans/nonexistent`,
      `/api/v1/agent/${target}/inventory`,
      `/api/v1/agent/${target}/jobs/nonexistent/result`
    ];
    for (const path of paths) {
      const response = await request(app).post(path).set(headers).send({});
      expect(response.status, path).toBe(401);
    }
  });
});
