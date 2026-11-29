# Known Limitations

- PostgreSQL is the configured production database, but this environment did not include PostgreSQL or Docker. The running backend therefore uses an explicitly labelled in-memory store until `DATABASE_URL` is configured and the Prisma-backed repository is supplied.
- WinGet integration has not been demonstrated on a real Windows 10/11 host in this environment.
- The agent verifies a newly installed version after WinGet execution, but exact version matching can differ because package publishers use varying version formats.
- Release metadata is limited to values returned by WinGet or explicitly supplied in a scan.
- Public vulnerability advisory ingestion is not implemented; security findings remain empty until a verified source adapter is added.
- Scheduled scans and notification delivery are represented as settings but are not scheduled background services.
- A formal signed agent installer, elevation UX and Windows service wrapper are not included in the MVP package.
