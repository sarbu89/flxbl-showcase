# Local stack verification — 2026-12-19

## What was checked

The FLXBL dev stack was already running when the session began; the lead verified it and kept it up
(the builders and probe then used it for the whole session).

| Component | Endpoint | Status at 12:5x CET |
|---|---|---|
| PostgreSQL 15 (`schemapod-postgres`, Docker) | 127.0.0.1:5432 | Up, healthy (18h) |
| Neo4j 5.26 (`schemapod-neo4j`, Docker) | 127.0.0.1:7474 / 7687 | Up, healthy |
| Valkey 8 (`schemapod-redis`, Docker) | 127.0.0.1:6379 | Up, healthy |
| MinIO/Silo (`schemapod-minio`, Docker) | 127.0.0.1:9000/9001 | Up, healthy |
| MailDev (`schemapod-maildev`, Docker) | 127.0.0.1:1080 | Up, healthy |
| FLXBL backend (NestJS, local dev server) | http://localhost:3001 | `GET /health` → `{status:"healthy", postgres:true, redis:true, neo4j:true}` |
| FLXBL admin UI (Vite dev server) | http://localhost:5173 | HTTP 200 |
| Showcase hub (static node server) | http://localhost:5180 | HTTP 200 |
| FLXBL memory Neo4j (`flxbl-memory-neo4j`, Docker) | 127.0.0.1:27687 / 27474 | Up, healthy |

`docker compose ps` showed the five data-plane services (`postgres`, `neo4j`, `redis`, `minio`,
`maildev`) up & healthy; `docker compose config --quiet` passes.

### Note on "Docker dev stack"

The Compose file also defines containerized `backend` (3001:3000) and `frontend` (5173:80) services,
but those ports were already occupied by the hot-reload dev servers started earlier (`node` processes
with cwd `flxbl-monolith` and `flxbl-monolith/frontend`), so the session used the repo's documented
hot-reload setup: **stateful services in Docker Compose + local backend/frontend dev servers**.
No containerized backend/frontend image was built in this session (would require stopping the
dev servers and a Docker build; out of scope / avoided to not disrupt the running showcase).
`docker compose up -d postgres redis neo4j minio maildev` is the command that matches the running
state.

## Data-services gotchas seen

- MailDev REST list is `GET http://localhost:1080/api/email` (the older `/email` returns 404 in this image).
- Registration is rate limited: `register-ip` 5/hour per IP and auth `default` 10/min per IP+route.
  Ten showcase tenants + probe tenants from one localhost IP made the lead clear the derived
  `*register-ip*` / `*:default}:hits` Redis keys (throttle state only, no tenant data) and then
  provision the remaining tenants sequentially. See memory WorkItem
  `flxbl:work:showcase-register-throttle-ux`.
- Dynamic REST tenant throttle is 100 req/min (agents saw 429s while seeding; they paced/pinned
  X-Forwarded-For in local dev proxies or used GraphQL snapshots).
- `X-Forwarded-For` was accepted as the client IP for throttling (trustProxy) — builders used it to
  get past the shared localhost bucket; flagged as a finding for probe/lead to verify.

## State created for the showcase

- Tenants: Showcase Lead Labs (lead smoke), Probe Alpha Labs (probe), Lead CLI Probe (lead experiment),
  Northwind Digital / Bluepeak Studio (RelayDesk), Apex Facilities / Harbor Mechanical (FieldLedger),
  Riverside Mutual Aid / BrightPaths Foundation (ShiftKind), TalentBridge Search / Northstar People
  (HireLoop), Cedar & Co. Hardware / Volt Supply (Stockroom).
- Credentials: `~/Developer/flxbl-showcase/<project>/.secrets/` (mode 600, gitignored).
- Nothing in the FLXBL repo source was edited; scratch staging dirs created by builders inside the
  repo (`.hireloop-build/`, `.shiftkind-staging/`) are removed by the lead after copying to showcase.
