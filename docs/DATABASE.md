# Database

PostgreSQL 16 is the production persistence target. Prisma models cover users, devices, agent credentials, applications, release metadata, scan jobs, update jobs, audit events and security findings.

The schema includes ownership, package identity, timestamps, indexes and historical jobs. Detailed inventory and operation state should be retained according to the configured retention policy.

Commands:

```powershell
cd backend
npm run prisma:generate
npm run prisma:migrate
```

The API is also capable of an explicitly labelled in-memory fallback when `DATABASE_URL` is absent. This fallback is not a substitute for PostgreSQL and loses data on restart.
