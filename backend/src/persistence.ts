import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { Prisma, PrismaClient } from "@prisma/client";
import { store, type StoreApplication, type StoreDevice, type StoreFinding, type StoreJob } from "./store.js";

const backendEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), "../.env");
const rootEnvPath = resolve(backendEnvPath, "..", "..", ".env");
if (process.env.DATABASE_URL === undefined && existsSync(backendEnvPath)) process.loadEnvFile(backendEnvPath);
if (process.env.DATABASE_URL === undefined && existsSync(rootEnvPath)) process.loadEnvFile(rootEnvPath);

const prisma = process.env.DATABASE_URL ? new PrismaClient() : undefined;
let initialization: Promise<void> | undefined;
let persistenceQueue = Promise.resolve();

const asIso = (value: Date | null | undefined) => value?.toISOString();
const asDate = (value: string | undefined) => value ? new Date(value) : undefined;
const jsonValue = (value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined => {
  if (value === undefined) return undefined;
  return value === null ? Prisma.JsonNull : value as Prisma.InputJsonValue;
};

export function initializePersistence(): Promise<void> {
  if (!prisma) return Promise.resolve();
  if (!initialization) {
    initialization = (async () => {
      await prisma.$connect();
      const [users, devices, applications, scans, updates, audit, findings, sessions] = await Promise.all([
        prisma.user.findMany(),
        prisma.device.findMany({ include: { credentials: { where: { revokedAt: null }, orderBy: { createdAt: "desc" }, take: 1 } } }),
        prisma.application.findMany({ where: { isArchived: false }, include: { release: true } }),
        prisma.scanJob.findMany(),
        prisma.updateJob.findMany(),
        prisma.auditEvent.findMany({ orderBy: { createdAt: "desc" } }),
        prisma.securityFinding.findMany(),
        prisma.session.findMany()
      ]);

      store.users = users.map(({ id, email, passwordHash }) => ({ id, email, passwordHash }));
      store.devices = devices.map((device): StoreDevice => ({
        id: device.id,
        ownerId: device.ownerId,
        name: device.name,
        osVersion: device.osVersion ?? undefined,
        agentVersion: device.agentVersion ?? undefined,
        status: device.status as StoreDevice["status"],
        lastSeenAt: asIso(device.lastSeenAt),
        pairingCode: device.pairingCode ?? undefined,
        pairingExpiresAt: asIso(device.pairingExpiresAt),
        credentialHash: device.credentials[0]?.credentialHash,
        createdAt: device.createdAt.toISOString()
      }));
      store.applications = applications.map((application): StoreApplication => ({
        id: application.id,
        deviceId: application.deviceId,
        displayName: application.displayName,
        publisher: application.publisher ?? undefined,
        installedVersion: application.installedVersion ?? undefined,
        packageId: application.packageId ?? undefined,
        source: application.source ?? undefined,
        availableVersion: application.availableVersion ?? undefined,
        matchStatus: application.matchStatus as StoreApplication["matchStatus"],
        release: application.release ? {
          version: application.release.version,
          releaseDate: application.release.releaseDate ?? undefined,
          changelogUrl: application.release.changelogUrl ?? undefined,
          publisherUrl: application.release.publisherUrl ?? undefined,
          source: application.release.source,
          fetchedAt: asIso(application.release.fetchedAt)
        } : undefined,
        updatedAt: application.updatedAt.toISOString()
      }));
      store.jobs = [
        ...scans.map((job): StoreJob => ({
          id: job.id, deviceId: job.deviceId, kind: "scan", state: job.state,
          startedAt: asIso(job.startedAt), endedAt: asIso(job.endedAt),
          errorSummary: job.errorSummary ?? undefined, createdAt: job.createdAt.toISOString()
        })),
        ...updates.map((job): StoreJob => ({
          id: job.id, deviceId: job.deviceId, kind: (job.kind === "upgrade" ? "upgrade" : "update"), state: job.state,
          applicationId: job.applicationId, targetVersion: job.targetVersion,
          packageId: job.packageId, beforeVersion: job.beforeVersion ?? undefined,
          afterVersion: job.afterVersion ?? undefined, exitCode: job.exitCode ?? undefined,
          verification: job.verification as StoreJob["verification"],
          diagnostic: job.diagnostic ?? undefined, initiatedBy: job.initiatorId,
          startedAt: asIso(job.startedAt), endedAt: asIso(job.endedAt), createdAt: job.createdAt.toISOString()
        }))
      ];
      store.audit = audit.map((event) => ({
        id: event.id, actorId: event.actorId ?? undefined, deviceId: event.deviceId ?? undefined,
        eventType: event.eventType, target: event.target ?? undefined,
        metadata: event.metadata ?? undefined, createdAt: event.createdAt.toISOString()
      }));
      store.findings = findings.map((finding): StoreFinding => ({
        id: finding.id, packageId: finding.packageId, advisoryId: finding.advisoryId,
        severity: finding.severity, affectedRange: finding.affectedRange ?? undefined,
        source: finding.source, lastVerifiedAt: finding.lastVerifiedAt.toISOString()
      }));
      store.sessions = sessions.map((session) => ({
        id: session.id, userId: session.userId, tokenHash: session.tokenHash,
        expiresAt: session.expiresAt.toISOString(), createdAt: session.createdAt.toISOString()
      }));
    })();
  }
  return initialization;
}

export function recordSession(userId: string, token: string, expiresAt: Date): void {
  if (!prisma) return;
  store.sessions.push({
    id: store.id("session"),
    userId,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: expiresAt.toISOString(),
    createdAt: store.now()
  });
}

export function persistStore(): Promise<void> {
  if (!prisma) return Promise.resolve();
  const save = async () => {
    await initializePersistence();
    await prisma!.$transaction(async (tx) => {
      for (const user of store.users) {
        await tx.user.upsert({
          where: { id: user.id },
          create: user,
          update: { email: user.email, passwordHash: user.passwordHash }
        });
      }

      for (const device of store.devices) {
        await tx.device.upsert({
          where: { id: device.id },
          create: {
            id: device.id, ownerId: device.ownerId, name: device.name,
            osVersion: device.osVersion, agentVersion: device.agentVersion,
            status: device.status, lastSeenAt: asDate(device.lastSeenAt),
            pairingCode: device.pairingCode, pairingExpiresAt: asDate(device.pairingExpiresAt), createdAt: new Date(device.createdAt)
          },
          update: {
            ownerId: device.ownerId, name: device.name, osVersion: device.osVersion,
            agentVersion: device.agentVersion, status: device.status,
            lastSeenAt: asDate(device.lastSeenAt), pairingCode: device.pairingCode,
            pairingExpiresAt: asDate(device.pairingExpiresAt)
          }
        });
        if (device.credentialHash) {
          await tx.agentCredential.upsert({
            where: { id: `${device.id}_credential` },
            create: { id: `${device.id}_credential`, deviceId: device.id, credentialHash: device.credentialHash },
            update: { credentialHash: device.credentialHash, revokedAt: null }
          });
        } else {
          await tx.agentCredential.updateMany({
            where: { deviceId: device.id, revokedAt: null },
            data: { revokedAt: new Date() }
          });
        }
      }

      for (const application of store.applications) {
        const applicationData = {
          deviceId: application.deviceId, displayName: application.displayName,
          publisher: application.publisher, installedVersion: application.installedVersion,
          packageId: application.packageId, source: application.source,
          availableVersion: application.availableVersion, matchStatus: application.matchStatus,
          isArchived: false, updatedAt: new Date(application.updatedAt)
        };
        await tx.application.upsert({
          where: { id: application.id },
          create: { id: application.id, ...applicationData },
          update: applicationData
        });
        if (application.release) {
          const releaseData = {
            packageId: application.packageId ?? null,
            version: application.release.version,
            channel: null,
            releaseDate: application.release.releaseDate,
            changelogUrl: application.release.changelogUrl,
            publisherUrl: application.release.publisherUrl,
            source: application.release.source,
            fetchedAt: asDate(application.release.fetchedAt)
          };
          await tx.releaseMetadata.upsert({
            where: { applicationId: application.id },
            create: { applicationId: application.id, ...releaseData },
            update: releaseData
          });
        } else {
          await tx.releaseMetadata.deleteMany({ where: { applicationId: application.id } });
        }
      }

      await tx.application.updateMany({
        where: { id: { notIn: store.applications.map(({ id }) => id) }, isArchived: false },
        data: { isArchived: true }
      });

      for (const job of store.jobs) {
        if (job.kind === "scan") {
          await tx.scanJob.upsert({
            where: { id: job.id },
            create: {
              id: job.id, deviceId: job.deviceId, state: job.state,
              startedAt: asDate(job.startedAt), endedAt: asDate(job.endedAt),
              errorSummary: job.errorSummary, createdAt: new Date(job.createdAt)
            },
            update: {
              deviceId: job.deviceId, state: job.state, startedAt: asDate(job.startedAt),
              endedAt: asDate(job.endedAt), errorSummary: job.errorSummary
            }
          });
        } else if (job.applicationId && job.initiatedBy && job.targetVersion && job.packageId) {
          await tx.updateJob.upsert({
            where: { id: job.id },
            create: {
              id: job.id, deviceId: job.deviceId, applicationId: job.applicationId,
              kind: job.kind,
              initiatorId: job.initiatedBy, targetVersion: job.targetVersion,
              packageId: job.packageId, state: job.state, exitCode: job.exitCode,
              beforeVersion: job.beforeVersion, afterVersion: job.afterVersion,
              verification: job.verification, diagnostic: jsonValue(job.diagnostic),
              confirmedAt: new Date(job.createdAt), startedAt: asDate(job.startedAt),
              endedAt: asDate(job.endedAt), createdAt: new Date(job.createdAt)
            },
            update: {
              deviceId: job.deviceId, applicationId: job.applicationId,
              kind: job.kind,
              initiatorId: job.initiatedBy, targetVersion: job.targetVersion,
              packageId: job.packageId, state: job.state, exitCode: job.exitCode,
              beforeVersion: job.beforeVersion, afterVersion: job.afterVersion,
              verification: job.verification, diagnostic: jsonValue(job.diagnostic),
              startedAt: asDate(job.startedAt), endedAt: asDate(job.endedAt)
            }
          });
        }
      }

      for (const event of store.audit) {
        await tx.auditEvent.upsert({
          where: { id: event.id },
          create: {
            id: event.id, actorId: event.actorId, deviceId: event.deviceId,
            eventType: event.eventType, target: event.target,
            metadata: jsonValue(event.metadata), createdAt: new Date(event.createdAt)
          },
          update: {
            actorId: event.actorId, deviceId: event.deviceId,
            eventType: event.eventType, target: event.target,
            metadata: jsonValue(event.metadata)
          }
        });
      }

      for (const finding of store.findings) {
        await tx.securityFinding.upsert({
          where: { id: finding.id },
          create: {
            id: finding.id, packageId: finding.packageId, advisoryId: finding.advisoryId,
            severity: finding.severity, affectedRange: finding.affectedRange,
            source: finding.source, lastVerifiedAt: new Date(finding.lastVerifiedAt)
          },
          update: {
            packageId: finding.packageId, advisoryId: finding.advisoryId,
            severity: finding.severity, affectedRange: finding.affectedRange,
            source: finding.source, lastVerifiedAt: new Date(finding.lastVerifiedAt)
          }
        });
      }

      for (const session of store.sessions) {
        await tx.session.upsert({
          where: { id: session.id },
          create: {
            id: session.id, userId: session.userId, tokenHash: session.tokenHash,
            expiresAt: new Date(session.expiresAt), createdAt: new Date(session.createdAt)
          },
          update: {
            userId: session.userId, tokenHash: session.tokenHash,
            expiresAt: new Date(session.expiresAt)
          }
        });
      }
    });
  };
  persistenceQueue = persistenceQueue.then(save);
  return persistenceQueue;
}
