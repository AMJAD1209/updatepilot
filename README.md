# UpdatePilot

UpdatePilot is a Windows-first software update intelligence MVP. It combines a Next.js dashboard, an Express/Prisma API, PostgreSQL persistence, and a local Node.js Windows agent that uses WinGet.

## Structure

- `frontend/` — Next.js, React, TypeScript dashboard
- `backend/` — Express REST API, Prisma/PostgreSQL models, Swagger
- `windows-agent/` — local Windows inventory, WinGet matching, update execution
- `database/` — PostgreSQL deployment and schema notes
- `docs/` — API, architecture, database, setup and user documentation
- `tests/` — cross-project test notes

## Quick start

### PostgreSQL

Install PostgreSQL 16 or run Docker Compose:

```powershell
docker compose up -d postgres
```

Create `backend/.env` or copy `.env.example` from the repository root:

```text
DATABASE_URL=postgresql://updatepilot:updatepilot@localhost:5432/updatepilot?schema=public
JWT_SECRET=<long-random-secret>
PORT=4000
```

If no database is configured, the backend explicitly starts with an in-memory store for development and testing. This mode is not durable and must not be used for production.

### Backend

```powershell
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

API documentation: `http://localhost:4000/api/docs`

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`, create an account, and sign in.

### Windows agent

The agent requires Windows 10/11 and WinGet.

1. Start the backend and sign in.
2. Open **Agent management** and enter a device name, then select **Pair device**.
3. Copy the pairing code.
4. Run:

```powershell
cd windows-agent
npm install
$env:AGENT_BACKEND_URL="http://localhost:4000"
$env:AGENT_PAIRING_CODE="<pairing code>"
npm start
```

The agent persists `agent.json` in its working directory. Run with the needed Windows installer privileges; elevation is not silently bypassed.

## Tests

```powershell
cd backend
npm test
```

Frontend build and Playwright tests should be run after environment setup:

```powershell
cd frontend
npm run build
npx playwright install chromium
npm test
```
