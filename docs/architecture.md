# Architecture

## Phase 1 baseline

Nexora Panel is a TypeScript npm-workspaces monorepo. `apps/frontend` is a Next.js App Router application; `apps/backend` is a separately deployable Fastify REST API. The frontend calls the API through a same-origin `/api` rewrite so browser requests do not need a public backend origin.

The API is the security boundary for authentication, authorization, database access, and all node operations. The browser must never receive Wings credentials or connect to a Docker socket. PostgreSQL is the source of truth, Redis is reserved for ephemeral state and queued work, and a backend Wings adapter will mediate operations on registered nodes.

## Planned service boundaries

- **Frontend:** English customer and administrator interfaces; no authority-bearing permission decisions.
- **Backend:** REST API, validation, authentication, RBAC, audit events, and integrations.
- **Database:** PostgreSQL models and migrations for users, nodes, servers, configuration, and audit history.
- **Queue/cache:** Redis for rate-limit state and durable background job coordination where appropriate.
- **Node agent:** Pterodactyl Wings on each hosting node; the control plane connects using node-specific secrets stored server-side.

## Trust boundaries

1. Public browser traffic terminates at the frontend/reverse proxy.
2. The frontend forwards API requests to the private backend service.
3. Only the backend may access database credentials, Redis credentials, or Wings node credentials.
4. Customer workload containers are created and isolated by Wings; Nexora does not expose the Docker socket to the public-facing application.
5. Administrative operations require backend-enforced role and resource authorization.

## Phase 2 implementation

- PostgreSQL/Prisma models currently cover users, system roles, permissions, role assignments, sessions, and audit events.
- Passwords use asynchronous scrypt hashing; session cookies contain random opaque values while PostgreSQL stores only SHA-256 token hashes.
- Registration is disabled unless `REGISTRATION_ENABLED=true`. The first administrator is provisioned by a local CLI command after database seeding.
- Mutating requests require an exact configured `Origin`; authenticated mutations additionally require a session-bound CSRF token.
- Authentication/admin responses are marked `Cache-Control: no-store`; login and registration are rate-limited per API process.
- The default API does not trust forwarded IP headers. Configure `TRUSTED_PROXIES` only for known proxy IPs/CIDRs that overwrite those headers.

## Delivery status

The repository implements the branded frontend, process-level API health endpoint, PostgreSQL identity/RBAC foundation, authentication routes, and an administrator-only account listing. Redis, node registration, Wings connectivity, server provisioning, customer workload APIs, and production installation are not implemented. This is not a production-ready hosting platform.
