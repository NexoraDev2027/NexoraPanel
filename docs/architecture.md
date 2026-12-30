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

## Delivery status

The repository currently implements the branded frontend foundation and a process-level API health endpoint only. It does not yet implement authentication, database persistence, Redis, node registration, Wings connectivity, provisioning, or production installation. Those features must be implemented and verified in their respective phases before a production-ready claim.
