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
});
