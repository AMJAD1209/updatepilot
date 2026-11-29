# UpdatePilot Architecture

The browser communicates only with the authenticated Express REST API. The API authenticates device-owned operations and persists inventory and job state in PostgreSQL through Prisma.

The Windows agent is the only component that performs local discovery or package-manager operations. It authenticates with a device ID and credential in a narrow channel. Browser-supplied values never become shell commands.

Flow:

```text
Next.js dashboard -> authenticated REST API -> PostgreSQL
                                      |
                              in-memory MVP fallback
                                      |
Windows agent -> authenticated agent channel -> API -> job state
       |
 WinGet / Windows registry
```

Scans and updates are persistent job concepts. Update operations require backend validation and explicit `confirmed: true` before the agent may claim a job.
