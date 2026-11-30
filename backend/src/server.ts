import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import pino from "pino";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { initializePersistence, persistStore, recordSession } from "./persistence.js";
import { store, type StoreJob } from "./store.js";

const app = express();
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const jwtSecret = process.env.JWT_SECRET ?? "development-only-change-me";
const port = Number(process.env.PORT || 4000);
const startedAt = Date.now();

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: process.env.CORS_ORIGIN || process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN || "http://localhost:3000", credentials: true }));
app.use(express.json({ limit: "1mb" }));

type AuthRequest = Request & { userId?: string };

function auth(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.method === "POST" && req.path.startsWith("/agent/")) return next();
  const token = req.headers.authorization?.replace(/^Bearer /i, "");
  if (!token) return res.status(401).json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } });
  try {
    const payload = jwt.verify(token, jwtSecret) as { sub: string };
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ success: false, error: { code: "INVALID_TOKEN", message: "Authentication required" } });
  }
}

function ok(res: Response, data: unknown, status = 200) {
  res.status(status).json({ success: true, data });
}

function syncDeviceStatus() {
  const cutoff = Date.now() - 30_000;
  for (const device of store.devices) {
    if (device.status === "revoked") continue;
    if (device.lastSeenAt && Date.parse(device.lastSeenAt) >= cutoff) device.status = "online";
    else if (device.status === "online") device.status = "offline";
  }
}

function pairingCodeMatches(actual: string | undefined, provided: string) {
  if (!actual) return false;
  return actual === provided || actual.replace(/-/g, "").toLowerCase() === provided.replace(/-/g, "").toLowerCase();
}

function withApplicationDetails(job: StoreJob): StoreJob {
  const application = (job.applicationId
    ? store.applications.find((item) => item.id === job.applicationId)
    : undefined) ?? (job.packageId
    ? store.applications.find((item) => item.deviceId === job.deviceId && item.packageId === job.packageId)
    : undefined);
  return {
    ...job,
    applicationName: application?.displayName,
    packageId: job.packageId ?? application?.packageId
  };
}

function validate(schema: z.ZodTypeAny) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const validationDetails = result.error.issues.map(({ code, path, message }) => ({ code, path, message }));
      logger.warn({ method: req.method, path: req.path, validationDetails }, "Request validation failed");
      return res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid request", details: result.error.flatten() } });
    }
    req.body = result.data;
    next();
  };
}

app.use((req, _res, next) => {
  logger.info({ method: req.method, path: req.path }, "request");
  next();
});

app.use((req, res, next) => {
  void initializePersistence().then(() => {
    syncDeviceStatus();
    const originalJson = res.json.bind(res);
    let persisting = false;
    res.json = ((body: unknown) => {
      if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method) || persisting) return originalJson(body);
      persisting = true;
      void persistStore().then(() => originalJson(body)).catch(next);
      return res;
    }) as Response["json"];
    next();
  }).catch(next);
});

app.get("/api/v1/health", (_req, res) => ok(res, { status: "ok", database: process.env.DATABASE_URL ? "configured" : "memory-fallback" }));

app.post("/api/v1/auth/register", validate(z.object({ email: z.email(), password: z.string().min(12) })), async (req, res) => {
  const existing = store.users.find((u) => u.email === req.body.email);
  if (existing) return res.status(409).json({ success: false, error: { code: "CONFLICT", message: "Email already registered" } });
  const user = { id: store.id("user"), email: req.body.email, passwordHash: await bcrypt.hash(req.body.password, 12) };
  store.users.push(user);
  const token = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: "8h" });
  recordSession(user.id, token, new Date(Date.now() + 8 * 60 * 60 * 1000));
  ok(res, { token, user: { id: user.id, email: user.email } }, 201);
});

app.post("/api/v1/auth/login", validate(z.object({ email: z.email(), password: z.string().min(1) })), async (req, res) => {
  const user = store.users.find((u) => u.email === req.body.email);
  if (!user || !user.passwordHash || !(await bcrypt.compare(req.body.password, user.passwordHash))) {
    return res.status(401).json({ success: false, error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } });
  }
  const token = jwt.sign({ sub: user.id }, jwtSecret, { expiresIn: "8h" });
  recordSession(user.id, token, new Date(Date.now() + 8 * 60 * 60 * 1000));
  ok(res, { token, user: { id: user.id, email: user.email } });
});

app.use("/api/v1", auth);

app.get("/api/v1/dashboard", (req: AuthRequest, res) => {
  const devices = store.devices.filter((d) => d.ownerId === req.userId);
  const ids = new Set(devices.map((d) => d.id));
  const apps = store.applications.filter((a) => ids.has(a.deviceId));
  const jobs = store.jobs.filter((j) => ids.has(j.deviceId));
  ok(res, {
    totalApplications: apps.length,
    availableUpdates: apps.filter((a) => a.availableVersion && a.availableVersion !== a.installedVersion && a.matchStatus === "matched").length,
    upToDate: apps.filter((a) => a.matchStatus === "matched" && a.availableVersion === a.installedVersion).length,
    agentStatus: devices.length ? devices.some((d) => d.status === "online") ? "online" : "offline" : "not_paired",
    lastScan: jobs.filter((j) => j.kind === "scan").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null,
    recentActivities: store.audit.filter((a) => !a.deviceId || ids.has(a.deviceId)).slice(0, 10)
  });
});

app.get("/api/v1/devices", (req: AuthRequest, res) => {
  ok(res, store.devices.filter((d) => d.ownerId === req.userId));
});

const pairingCodeSchema = z.object({
  name: z.string().min(1).max(100).optional().default("Windows PC"),
  osVersion: z.string().optional(),
  agentVersion: z.string().optional(),
  pairingCode: z.string().min(8).max(32).optional()
});

function createPairing(req: AuthRequest, res: Response, legacyResponse = false) {
  const raw = req.body.pairingCode?.trim();
  let pairingCode = raw;
  if (!pairingCode) {
    do {
      const codePart = randomBytes(4).toString("hex").toUpperCase();
      pairingCode = `UPDT-${codePart.slice(0, 4)}-${codePart.slice(4, 8)}`;
    } while (store.devices.some((device) =>
      device.pairingCode === pairingCode &&
      device.status === "pending" &&
      (!device.pairingExpiresAt || Date.parse(device.pairingExpiresAt) > Date.now())
    ));
  }
  if (raw && store.devices.some((device) => pairingCodeMatches(device.pairingCode, raw) && device.status !== "revoked")) {
    return res.status(409).json({ success: false, error: { code: "PAIRING_CODE_CONFLICT", message: "Pairing code is already in use" } });
  }
  const pairingExpiresAt = raw && /^[a-f0-9]{8,}$/i.test(raw.replace(/-/g, "")) ? undefined : new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const credentialHash = randomBytes(32).toString("hex");
  const device = {
    id: store.id("device"), ownerId: req.userId!, name: req.body.name,
    osVersion: req.body.osVersion, agentVersion: req.body.agentVersion,
    status: "pending" as const, pairingCode, pairingExpiresAt, credentialHash, createdAt: store.now()
  };
  store.devices.push(device);
  store.auditEvent({ actorId: req.userId, deviceId: device.id, eventType: "pairing_code.created" });
  ok(res, {
    id: device.id,
    pairingCode,
    expiresAt: pairingExpiresAt,
    ...(legacyResponse ? { pairingSecret: credentialHash } : {})
  }, 201);
}

app.post("/api/v1/agents/pairing-codes", validate(pairingCodeSchema), (req: AuthRequest, res) => createPairing(req, res));
app.post("/api/v1/devices/pair", validate(pairingCodeSchema), (req: AuthRequest, res) => createPairing(req, res, true));

app.post("/api/v1/devices/:id/revoke", (req: AuthRequest, res) => {
  const device = store.devices.find((d) => d.id === req.params.id && d.ownerId === req.userId);
  if (!device) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Device not found" } });
  device.status = "revoked"; device.credentialHash = undefined;
  store.auditEvent({ actorId: req.userId, deviceId: device.id, eventType: "device.revoked", target: device.name });
  ok(res, { id: device.id, status: device.status });
});

app.post("/api/v1/devices/:id/scans", (req: AuthRequest, res) => {
  const device = store.devices.find((d) => d.id === req.params.id && d.ownerId === req.userId);
  if (!device) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Device not found" } });
  if (device.status === "revoked") return res.status(409).json({ success: false, error: { code: "DEVICE_REVOKED", message: "Device credentials have been revoked" } });
  const job = { id: store.id("scan"), deviceId: device.id, kind: "scan" as const, state: "queued", createdAt: store.now() };
  store.jobs.push(job);
  store.auditEvent({ actorId: req.userId, deviceId: device.id, eventType: "scan.requested" });
  ok(res, withApplicationDetails(job), 202);
});

app.get("/api/v1/scans/:id", (req: AuthRequest, res) => {
  const job = store.jobs.find((j) => j.id === req.params.id && store.devices.some((d) => d.id === j.deviceId && d.ownerId === req.userId));
  if (!job) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Job not found" } });
  ok(res, withApplicationDetails(job));
});

app.get("/api/v1/applications", (req: AuthRequest, res) => {
  const deviceIds = new Set(store.devices.filter((d) => d.ownerId === req.userId).map((d) => d.id));
  const search = String(req.query.search ?? "").toLowerCase();
  const status = String(req.query.status ?? "");
  const requestedDeviceId = String(req.query.deviceId ?? "");
  let apps = store.applications.filter((a) => deviceIds.has(a.deviceId) && (!requestedDeviceId || a.deviceId === requestedDeviceId));
  if (search) apps = apps.filter((a) => `${a.displayName} ${a.publisher ?? ""} ${a.packageId ?? ""}`.toLowerCase().includes(search));
  if (status === "updates") {
    apps = apps.filter((a) => a.matchStatus === "matched" && a.availableVersion && a.availableVersion !== a.installedVersion);
  } else if (status) {
    apps = apps.filter((a) => a.matchStatus === status);
  }
  const sort = String(req.query.sort ?? "name");
  if (sort === "name") apps.sort((a, b) => a.displayName.localeCompare(b.displayName));
  if (sort === "version") apps.sort((a, b) => (b.installedVersion ?? "").localeCompare(a.installedVersion ?? ""));
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
  const total = apps.length;
  ok(res, { items: apps.slice((page - 1) * limit, page * limit), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

app.get("/api/v1/applications/:id", (req: AuthRequest, res) => {
  const appRecord = store.applications.find((a) => a.id === req.params.id);
  if (!appRecord || !store.devices.some((d) => d.id === appRecord.deviceId && d.ownerId === req.userId)) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Application not found" } });
  ok(res, appRecord);
});

app.get("/api/v1/updates", (req: AuthRequest, res) => {
  const deviceIds = new Set(store.devices.filter((d) => d.ownerId === req.userId).map((d) => d.id));
  ok(res, store.applications.filter((a) => deviceIds.has(a.deviceId) && a.matchStatus === "matched" && a.availableVersion && a.availableVersion !== a.installedVersion));
});

app.post("/api/v1/updates/:id/preview", (req: AuthRequest, res) => {
  const appRecord = store.applications.find((a) => a.id === req.params.id);
  if (!appRecord || !store.devices.some((d) => d.id === appRecord.deviceId && d.ownerId === req.userId)) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Application not found" } });
  if (appRecord.matchStatus !== "matched" || !appRecord.packageId || !appRecord.availableVersion) return res.status(409).json({ success: false, error: { code: "UNSUPPORTED_UPDATE", message: "This package cannot be updated safely from UpdatePilot" } });
  ok(res, { applicationId: appRecord.id, packageId: appRecord.packageId, installedVersion: appRecord.installedVersion, targetVersion: appRecord.availableVersion, source: appRecord.source, release: appRecord.release });
});

app.post("/api/v1/updates/:id/execute", validate(z.object({ targetVersion: z.string().min(1).max(100), confirmed: z.literal(true) })), (req: AuthRequest, res) => {
  const appRecord = store.applications.find((a) => a.id === req.params.id);
  if (!appRecord || !store.devices.some((d) => d.id === appRecord.deviceId && d.ownerId === req.userId)) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Application not found" } });
  if (appRecord.matchStatus !== "matched" || appRecord.availableVersion !== req.body.targetVersion || !appRecord.packageId) return res.status(409).json({ success: false, error: { code: "STALE_UPDATE", message: "The package or target version changed; refresh and preview again" } });
  const job = { id: store.id("update"), kind: "update" as const, deviceId: appRecord.deviceId, applicationId: appRecord.id, targetVersion: req.body.targetVersion, packageId: appRecord.packageId, beforeVersion: appRecord.installedVersion, state: "awaiting_agent", verification: "pending" as const, initiatedBy: req.userId, createdAt: store.now() };
  store.jobs.push(job);
  store.auditEvent({ actorId: req.userId, deviceId: appRecord.deviceId, eventType: "update.confirmed", target: `${appRecord.packageId}@${req.body.targetVersion}`, metadata: { jobId: job.id } });
  ok(res, withApplicationDetails(job), 202);
});

app.post("/api/v1/updates/upgrade", validate(z.object({
  packageId: z.string().min(1).max(500).optional(),
  deviceId: z.string().optional(),
  applicationId: z.string().optional(),
  targetVersion: z.string().min(1).max(100).optional()
}).refine((body) => body.applicationId || body.packageId, {
  message: "applicationId or packageId is required"
})), (req: AuthRequest, res) => {
  const ownedDeviceIds = new Set(store.devices.filter((d) => d.ownerId === req.userId).map((d) => d.id));
  const appRecord = req.body.applicationId
    ? store.applications.find((a) =>
      a.id === req.body.applicationId &&
      ownedDeviceIds.has(a.deviceId) &&
      (!req.body.deviceId || a.deviceId === req.body.deviceId)
    )
    : store.applications.find((a) =>
      ownedDeviceIds.has(a.deviceId) &&
      a.packageId === req.body.packageId &&
      (!req.body.deviceId || a.deviceId === req.body.deviceId)
    );
  if (!appRecord) return res.status(404).json({ success: false, error: { code: "PACKAGE_NOT_FOUND", message: "No owned application matches that package ID" } });
  if (req.body.packageId && appRecord.packageId !== req.body.packageId) {
    return res.status(409).json({ success: false, error: { code: "PACKAGE_MISMATCH", message: "The package ID does not match the selected application" } });
  }
  if (!appRecord.packageId) return res.status(409).json({ success: false, error: { code: "UNSUPPORTED_UPDATE", message: "The selected application has no package ID" } });
  if (appRecord.matchStatus !== "matched" || !appRecord.availableVersion) {
    return res.status(409).json({ success: false, error: { code: "UNSUPPORTED_UPDATE", message: "This package cannot be updated safely from UpdatePilot" } });
  }
  const targetVersion = req.body.targetVersion ?? appRecord.availableVersion;
  if (targetVersion !== appRecord.availableVersion) {
    return res.status(409).json({ success: false, error: { code: "STALE_UPDATE", message: "The requested target version is not the latest available version" } });
  }
  const job = {
    id: store.id("update"), kind: "upgrade" as const, deviceId: appRecord.deviceId,
    applicationId: appRecord.id, targetVersion, packageId: appRecord.packageId,
    beforeVersion: appRecord.installedVersion, state: "awaiting_agent",
    verification: "pending" as const, initiatedBy: req.userId, createdAt: store.now()
  };
  store.jobs.push(job);
  store.auditEvent({
    actorId: req.userId, deviceId: appRecord.deviceId, eventType: "update.confirmed",
    target: `${appRecord.packageId}@${targetVersion}`, metadata: { jobId: job.id, source: "updates.upgrade" }
  });
  ok(res, withApplicationDetails(job), 202);
});

app.get("/api/v1/jobs/:id", (req: AuthRequest, res) => {
  const job = store.jobs.find((j) => j.id === req.params.id);
  if (!job || !store.devices.some((d) => d.id === job.deviceId && d.ownerId === req.userId)) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Job not found" } });
  ok(res, withApplicationDetails(job));
});

app.get("/api/v1/history", (req: AuthRequest, res) => {
  const devices = store.devices.filter((d) => d.ownerId === req.userId);
  const deviceIds = new Set(devices.map((d) => d.id));
  const jobs = store.jobs.filter((j) => deviceIds.has(j.deviceId)).map(withApplicationDetails);
  const auditEvents = store.audit
    .filter((event) => event.deviceId ? deviceIds.has(event.deviceId) : event.actorId === req.userId)
    .map((event) => ({
      ...event,
      kind: "audit",
      state: "recorded",
      deviceName: devices.find((device) => device.id === event.deviceId)?.name
    }));
  ok(res, [...jobs, ...auditEvents].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
});

app.get("/api/v1/overview", (req: AuthRequest, res) => {
  syncDeviceStatus();
  const devices = store.devices.filter((d) => d.ownerId === req.userId);
  const deviceIds = new Set(devices.map((d) => d.id));
  const applications = store.applications.filter((a) => deviceIds.has(a.deviceId));
  const jobs = store.jobs.filter((j) => deviceIds.has(j.deviceId));
  const recentActivity = store.audit.filter((a) => !a.deviceId || deviceIds.has(a.deviceId)).slice(0, 20);
  const updateJobs = jobs.filter((j) => j.kind === "update" || j.kind === "upgrade");
  const availableUpdates = applications.filter((a) => a.matchStatus === "matched" && a.availableVersion && a.availableVersion !== a.installedVersion).length;
  const upToDate = applications.filter((a) => a.matchStatus === "matched" && a.availableVersion === a.installedVersion).length;
  ok(res, {
    database: { status: process.env.DATABASE_URL ? "connected" : "memory-fallback", configured: Boolean(process.env.DATABASE_URL) },
    db: { status: process.env.DATABASE_URL ? "connected" : "memory-fallback" },
    api: { version: "1.0.0", uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) },
    devices: {
      total: devices.length,
      online: devices.filter((d) => d.status === "online").length,
      offline: devices.filter((d) => d.status === "offline").length,
      pending: devices.filter((d) => d.status === "pending").length,
      revoked: devices.filter((d) => d.status === "revoked").length
    },
    applications: {
      total: applications.length,
      updatesAvailable: availableUpdates,
      upToDate,
      unsupported: applications.filter((a) => a.matchStatus === "unsupported").length,
      unmatched: applications.length - upToDate - availableUpdates
    },
    updates: {
      available: availableUpdates,
      queued: updateJobs.filter((j) => j.state === "queued" || j.state === "awaiting_agent").length,
      running: updateJobs.filter((j) => j.state === "running").length,
      completed: updateJobs.filter((j) => j.state === "completed").length,
      failed: updateJobs.filter((j) => j.state === "failed").length
    },
    recentActivity
  });
});

app.get("/api/v1/security/findings", (req: AuthRequest, res) => ok(res, store.findings));
app.get("/api/v1/settings", (req: AuthRequest, res) => ok(res, { theme: "system", scanPreferences: "manual", updateConfirmation: true, notifications: false, retentionDays: 90 }));
app.put("/api/v1/settings", validate(z.object({ theme: z.enum(["light", "dark", "system"]), scanPreferences: z.string(), updateConfirmation: z.boolean(), notifications: z.boolean(), retentionDays: z.number().int().min(1).max(3650) })), (req: AuthRequest, res) => ok(res, req.body));

// Narrow agent channel. Browser routes cannot use these endpoints.
app.post("/api/v1/agent/pair", validate(z.object({ pairingCode: z.string().min(8).max(32), name: z.string().min(1).max(100), osVersion: z.string().optional(), agentVersion: z.string().optional() })), (req, res) => {
  const device = store.devices.find((d) => pairingCodeMatches(d.pairingCode, req.body.pairingCode.trim()) && d.status !== "revoked");
  if (!device) return res.status(404).json({ success: false, error: { code: "INVALID_PAIRING_CODE", message: "Pairing code is invalid or expired" } });
  if (device.pairingExpiresAt && Date.parse(device.pairingExpiresAt) <= Date.now()) {
    return res.status(410).json({ success: false, error: { code: "PAIRING_CODE_EXPIRED", message: "Pairing code has expired" } });
  }
  device.name = req.body.name;
  device.osVersion = req.body.osVersion;
  device.agentVersion = req.body.agentVersion;
  device.status = "online";
  device.lastSeenAt = store.now();
  device.pairingCode = undefined;
  device.pairingExpiresAt = undefined;
  store.auditEvent({ deviceId: device.id, eventType: "agent.paired", target: device.name });
  ok(res, { deviceId: device.id, pairingSecret: device.credentialHash }, 200);
});

const agentAuth = (req: Request, res: Response, next: NextFunction) => {
  const secret = req.headers["x-agent-secret"];
  const deviceIdHeader = req.headers["x-agent-device"];
  const deviceId = Array.isArray(deviceIdHeader) ? deviceIdHeader[0] : deviceIdHeader;
  const pathDeviceId = req.params.deviceId;
  if (typeof pathDeviceId === "string" && pathDeviceId !== deviceId) {
    return res.status(401).json({ success: false, error: { code: "INVALID_AGENT_CREDENTIAL", message: "Invalid or revoked agent credentials" } });
  }
  const device = store.devices.find((d) => d.id === deviceId && d.credentialHash);
  if (!device || device.status === "revoked" || typeof secret !== "string") return res.status(401).json({ success: false, error: { code: "INVALID_AGENT_CREDENTIAL", message: "Invalid or revoked agent credentials" } });
  const provided = Buffer.from(secret);
  const expected = Buffer.from(device.credentialHash!);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return res.status(401).json({ success: false, error: { code: "INVALID_AGENT_CREDENTIAL", message: "Invalid or revoked agent credentials" } });
  device.lastSeenAt = store.now(); device.status = "online";
  next();
};

app.post("/api/v1/agent/:deviceId/heartbeat", agentAuth, validate(z.object({ agentVersion: z.string().optional(), hostname: z.string().optional() }).passthrough()), (req, res) => {
  const device = store.devices.find((d) => d.id === req.params.deviceId);
  if (device) {
    if (req.body.agentVersion) device.agentVersion = req.body.agentVersion;
    if (req.body.hostname) device.name = req.body.hostname;
  }
  ok(res, { pendingJobs: store.jobs.filter((j) => j.deviceId === req.params.deviceId && (j.state === "queued" || j.state === "awaiting_agent")).map(withApplicationDetails) });
});

app.post("/api/v1/agent/:deviceId/jobs/poll", agentAuth, (_req, res) => {
  const pendingJobs = store.jobs.filter((j) => j.deviceId === (_req.params as { deviceId: string }).deviceId && (j.state === "queued" || j.state === "awaiting_agent")).map(withApplicationDetails);
  ok(res, { pendingJobs });
});
const optionalScanString = z.string().nullish().transform((value) => value ?? undefined);
const scanApplicationSchema = z.object({
  displayName: z.string(),
  publisher: optionalScanString,
  installedVersion: optionalScanString,
  packageId: optionalScanString,
  source: optionalScanString,
  availableVersion: optionalScanString,
  matchStatus: z.enum(["matched", "unsupported", "unmatched", "unknown"]),
  release: z.object({
    version: z.string(),
    releaseDate: optionalScanString,
    changelogUrl: optionalScanString,
    publisherUrl: optionalScanString,
    source: z.string(),
    fetchedAt: optionalScanString
  }).nullish().transform((value) => value ?? undefined)
});
app.post("/api/v1/agent/:deviceId/scans/:jobId", agentAuth, validate(z.object({ state: z.enum(["running", "completed", "failed"]), applications: z.array(scanApplicationSchema).optional(), errorSummary: z.string().optional() })), (req, res) => {
  const deviceId = String(req.params.deviceId);
  const jobId = String(req.params.jobId);
  const job = store.jobs.find((j) => j.id === jobId && j.deviceId === deviceId && j.kind === "scan");
  if (!job) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Scan job not found" } });
  job.state = req.body.state;
  if (req.body.state === "running") job.startedAt = store.now();
  if (req.body.state === "completed" || req.body.state === "failed") job.endedAt = store.now();
  job.errorSummary = req.body.errorSummary;
  if (req.body.state === "completed" && req.body.applications) {
    store.applications = store.applications.filter((a) => a.deviceId !== deviceId);
    for (const item of req.body.applications) store.applications.push({ id: store.id("app"), deviceId, updatedAt: store.now(), ...item });
  }
  store.auditEvent({ deviceId, eventType: `scan.${req.body.state}` });
  ok(res, { id: job.id, state: job.state });
});

app.post("/api/v1/agent/:deviceId/inventory", agentAuth, validate(z.object({ applications: z.array(scanApplicationSchema) })), (req, res) => {
  const deviceId = String(req.params.deviceId);
  if (!store.devices.some((d) => d.id === deviceId)) {
    return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Agent device not found" } });
  }
  store.applications = store.applications.filter((a) => a.deviceId !== deviceId);
  for (const item of req.body.applications) {
    store.applications.push({ id: store.id("app"), deviceId, updatedAt: store.now(), ...item });
  }
  store.auditEvent({ deviceId, eventType: "inventory.updated", metadata: { applicationCount: req.body.applications.length } });
  ok(res, { deviceId, applicationCount: req.body.applications.length });
});
app.post("/api/v1/agent/:deviceId/jobs/:jobId/result", agentAuth, validate(z.object({ state: z.enum(["running", "completed", "failed", "cancelled"]), exitCode: z.number().int().optional(), afterVersion: z.string().optional(), verification: z.enum(["pending", "verified", "failed"]).optional(), diagnostic: z.unknown().optional(), errorSummary: z.string().optional() })), (req, res) => {
  const deviceId = String(req.params.deviceId);
  const jobId = String(req.params.jobId);
  const job = store.jobs.find((j) => j.id === jobId && j.deviceId === deviceId && (j.kind === "update" || j.kind === "upgrade"));
  if (!job) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Update job not found" } });
  Object.assign(job, req.body);
  if (req.body.state === "running") job.startedAt = store.now();
  if (["completed", "failed", "cancelled"].includes(req.body.state)) job.endedAt = store.now();
  if (job.applicationId && req.body.afterVersion) {
    const appRecord = store.applications.find((a) => a.id === job.applicationId);
    if (appRecord) appRecord.installedVersion = req.body.afterVersion;
  }
  store.auditEvent({ deviceId, eventType: `update.${req.body.state}`, target: job.packageId, metadata: { jobId: job.id, exitCode: job.exitCode } });
  ok(res, { id: job.id, state: job.state });
});

const openapi = {
  openapi: "3.0.3",
  info: { title: "UpdatePilot API", version: "1.0.0" },
  servers: [{ url: "/api/v1" }],
  paths: {
    "/dashboard": { get: { summary: "Overview dashboard" } },
    "/devices": { get: { summary: "List devices" } },
    "/devices/pair": { post: { summary: "Pair an agent" } },
    "/applications": { get: { summary: "List applications" } },
    "/updates": { get: { summary: "List available updates" } },
    "/history": { get: { summary: "Scan and update history" } }
  }
};
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openapi));

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  logger.error({ err }, "Unhandled request error");
  res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } });
});

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  app.listen(port, () => logger.info({ port }, "UpdatePilot backend listening"));
}

export { app };
