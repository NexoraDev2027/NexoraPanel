# Architecture

## Phase 1 baseline

Nexora Panel is a TypeScript npm-workspaces monorepo. `apps/frontend` is a Next.js App Router application; `apps/backend` is a separately deployable Fastify REST API. The frontend calls the API through a same-origin `/api` rewrite so browser requests do not need a public backend origin.

The API is the security boundary for authentication, authorization, database access, and all node operations. The browser must never receive Panel or Wings credentials or connect to a Docker socket. SQLite is the source of truth in a persistent local file; Redis is reserved for ephemeral state and queued work. The panel is single-instance while SQLite is the active database.

## Planned service boundaries

- **Frontend:** English customer and administrator interfaces; no authority-bearing permission decisions.
- **Backend:** REST API, validation, authentication, RBAC, audit events, and integrations.
- **Database:** SQLite models and migrations for users, nodes, servers, configuration, and audit history.
- **Queue/cache:** Redis for rate-limit state and durable background job coordination where appropriate.
- **Panel control plane:** Pterodactyl Panel Application API for server, Egg, allocation, and user provisioning; Application API credentials are encrypted and only used server-side.
- **Node agent:** Pterodactyl Wings on each hosting node; the control plane connects using node-specific secrets stored server-side.

## Trust boundaries

1. Public browser traffic terminates at the frontend/reverse proxy.
2. The frontend forwards API requests to the private backend service.
3. Only the backend may access database credentials, Redis credentials, or Pterodactyl Panel and Wings credentials.
4. Customer workload containers are created and isolated by Wings; Nexora does not expose the Docker socket to the public-facing application.
5. Administrative operations require backend-enforced role and resource authorization.

## Phase 2 implementation

- SQLite/Prisma models currently cover users, system roles, permissions, role assignments, sessions, nodes, and audit events.
- Passwords use asynchronous scrypt hashing; session cookies contain random opaque values while SQLite stores only SHA-256 token hashes.
- Registration is disabled unless `REGISTRATION_ENABLED=true`. The first administrator is provisioned by a local CLI command after database seeding.
- Mutating requests require an exact configured `Origin`; authenticated mutations additionally require a session-bound CSRF token.
- Authentication/admin responses are marked `Cache-Control: no-store`; login and registration are rate-limited per API process.
- The default API does not trust forwarded IP headers. Configure `TRUSTED_PROXIES` only for known proxy IPs/CIDRs that overwrite those headers.

## Phase 3 and Phase 4 implementation

- The account UI uses the real session endpoints; administrator account listing and status changes are protected by backend permissions. Suspension revokes the target user's sessions and writes an audit event.
- `Node` records persist HTTPS Wings origins and token IDs. Wings tokens are encrypted with AES-256-GCM using a dedicated 32-byte key supplied through `WINGS_CREDENTIAL_ENCRYPTION_KEY`; only the backend decrypts them.
- `PterodactylIntegration` stores one HTTPS Panel origin and its encrypted Application API token. The admin-only check calls `GET /api/application/nodes?per_page=1` with a bounded response, validates the list contract, and records only connection status and node count.
- Administrators may fetch the Panel Nest/Egg catalog with `GET /api/application/nests?per_page=100&include=eggs`; only IDs, names, and Docker image labels are returned. Installation scripts and Egg environment settings are intentionally not exposed or executed.
- The authenticated node check calls Wings `GET /api/system`, rejects redirects, bounds response size, validates the response shape, and records `ONLINE` or `OFFLINE` only from an actual request result. A failed check is logged and returned as an error, not represented as a successful response.
- Panel configuration and node checks are administrative operations. Panel and Wings tokens are AES-256-GCM encrypted with the server-side key supplied through `WINGS_CREDENTIAL_ENCRYPTION_KEY`; neither is returned to the browser.
- The database tests use stubbed Panel and Wings API responses; no real Panel or node has been verified. The current implementation does not provision servers or provide customer node operations.

## Delivery status

The project is not production-ready. Panel-backed server provisioning/lifecycle, Egg catalog, customer workload APIs, bot hosting, metrics/backups/diagnostics, Redis integration, and production installation are not implemented.

## Database transition

The pre-production Phase 2/4 PostgreSQL migrations were replaced by a SQLite baseline after the storage decision changed. The new baseline does not import data from an existing PostgreSQL database. No production installer has been released; any existing PostgreSQL deployment must be backed up and migrated with an explicit data conversion plan before switching.
