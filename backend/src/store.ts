export type StoreDevice = {
  id: string; ownerId: string; name: string; osVersion?: string; agentVersion?: string;
  status: "pending" | "online" | "offline" | "revoked"; lastSeenAt?: string; pairingCode?: string;
  pairingExpiresAt?: string; credentialHash?: string; createdAt: string;
};
export type StoreApplication = {
  id: string; deviceId: string; displayName: string; publisher?: string;
  installedVersion?: string; packageId?: string; source?: string;
  availableVersion?: string; matchStatus: "matched" | "unsupported" | "unmatched" | "unknown";
  release?: { version: string; releaseDate?: string; changelogUrl?: string; publisherUrl?: string; source: string; fetchedAt?: string };
  updatedAt: string;
};
export type StoreJob = {
  id: string; deviceId: string; state: string; kind: "scan" | "update" | "upgrade";
  applicationId?: string; applicationName?: string; targetVersion?: string; packageId?: string;
  beforeVersion?: string; afterVersion?: string; exitCode?: number;
  verification?: "pending" | "verified" | "failed";
  errorSummary?: string; diagnostic?: unknown; initiatedBy?: string;
  startedAt?: string; endedAt?: string; createdAt: string;
};
export type StoreFinding = { id: string; packageId: string; advisoryId: string; severity: string; affectedRange?: string; source: string; lastVerifiedAt: string };
export type StoreSession = { id: string; userId: string; tokenHash: string; expiresAt: string; createdAt: string };

class MemoryStore {
  users = [{ id: "local-admin", email: "admin@updatepilot.local", passwordHash: "" }];
  devices: StoreDevice[] = [];
  applications: StoreApplication[] = [];
  jobs: StoreJob[] = [];
  findings: StoreFinding[] = [];
  sessions: StoreSession[] = [];
  audit: Array<{ id: string; actorId?: string; deviceId?: string; eventType: string; target?: string; metadata?: unknown; createdAt: string }> = [];
  id(prefix: string) { return `${prefix}_${crypto.randomUUID()}`; }
  now() { return new Date().toISOString(); }
  auditEvent(event: Omit<MemoryStore["audit"][number], "id" | "createdAt">) {
    this.audit.unshift({ id: this.id("audit"), createdAt: this.now(), ...event });
  }
}

export const store = new MemoryStore();
