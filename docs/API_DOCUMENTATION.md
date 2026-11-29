# API Documentation

Interactive Swagger documentation is available at `/api/docs`.

All dashboard endpoints use `Authorization: Bearer <JWT>`.

## Core routes

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/v1/auth/register` | Register a local account |
| POST | `/api/v1/auth/login` | Obtain a JWT |
| GET | `/api/v1/dashboard` | Dashboard statistics |
| GET | `/api/v1/devices` | Owned devices |
| POST | `/api/v1/devices/pair` | Create pairing |
| POST | `/api/v1/devices/:id/scans` | Queue a scan |
| GET | `/api/v1/scans/:id` | Scan state |
| GET | `/api/v1/applications` | Paginated inventory |
| GET | `/api/v1/updates` | Supported available updates |
| POST | `/api/v1/updates/:id/preview` | Validate update proposal |
| POST | `/api/v1/updates/:id/execute` | Confirm update job |
| GET | `/api/v1/jobs/:id` | Job state |
| GET | `/api/v1/history` | Retained jobs |
| GET | `/api/v1/security/findings` | Verified findings |

Agent routes use `x-agent-device` and `x-agent-secret` and are not browser shell interfaces.
