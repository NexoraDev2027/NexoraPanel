# Nexora Panel

Nexora Panel is an open-source project to build a self-hosted control plane for Minecraft servers and Discord bots. It is designed to manage workloads on Linux VPS or dedicated-server nodes through Pterodactyl Wings; the web application is not a game-server runtime and does not directly manage the host Docker socket.

> **Development status:** Phases 3, 4, and 5 are in progress. The project uses SQLite for authentication/RBAC and encrypts Wings and Pterodactyl Application API credentials. It includes account sign-in, administrator account suspension/reactivation, and backend checks for configured Panel and Wings APIs. No real Panel or Wings node has been connected in validation; Minecraft provisioning, customer workload management, and production installation are not implemented. Do not use this version to host customer workloads.

## Project goals

- Java, Bedrock, and proxy server hosting, plus Discord bot hosting
- Backend-enforced authentication, role-based access, and server ownership
- Multiple Linux nodes connected through Pterodactyl Wings
- Isolated workloads with resource limits enforced by Wings and the host
- SQLite persistence, Redis-backed jobs, monitoring, backups, and diagnostics
- Secure self-hosted deployment with tested installation and update procedures

## Architecture

The project is a TypeScript npm-workspaces monorepo:

```text
apps/
  frontend/   Next.js App Router UI
  backend/    Fastify REST API
docs/         Architecture and delivery roadmap
```

The browser calls `/api/*` through a same-origin Next.js rewrite. The API is intended to be the only component with database, Redis, and Pterodactyl Panel/Wings credentials. SQLite is the durable database stored in a persistent file; Redis is reserved for ephemeral state and background work. Wings will manage containers on registered hosting nodes. See [docs/architecture.md](docs/architecture.md) and [docs/roadmap.md](docs/roadmap.md).

## Requirements

For the current development version:

- Node.js 22.12 or newer
- npm 11 or newer
- A persistent writable directory for the SQLite database

Production deployment requirements, including Linux distribution, CPU, RAM, disk, Docker, reverse proxy, and Wings compatibility, will be published after the installer and deployment topology are implemented and tested.

## Local development

```sh
umask 077
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
```

By default, the development database is `apps/backend/nexora.db`. Keep the SQLite file and its `-wal`/`-shm` sidecars on persistent storage. The production installer is not implemented yet; it is planned to create a persistent data directory and configure `DATABASE_URL` to that file.

Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in the ignored, mode-600 `.env` file, then create the initial administrator once:

```sh
npm run db:create-admin
```

Start the API:

```sh
npm run dev:backend
```

Start the frontend in a second terminal:

```sh
npm run dev:frontend
```

The frontend defaults to `http://127.0.0.1:4000` for the backend rewrite. Override `NEXORA_API_URL` when the API is hosted elsewhere. The implemented health endpoint is `GET /api/health`; it reports API process liveness only and does not claim that a database, Redis, or Wings node is ready.

SQLite is designed for one Nexora API instance and local durable state; multiple API replicas sharing a network filesystem are not supported. Public registration is disabled by default and can be enabled explicitly with `REGISTRATION_ENABLED=true`.
`TRUSTED_PROXIES` accepts a comma-separated list of trusted proxy IPs/CIDRs. Leave it empty unless the API is behind a proxy; in production, configure only the exact proxy addresses and ensure the proxy overwrites forwarded-IP headers.

Node registration and the Pterodactyl Panel integration require a stable `WINGS_CREDENTIAL_ENCRYPTION_KEY`. Generate one once with `openssl rand -base64 32`, place it in the ignored mode-600 `.env`, and keep a protected backup. Losing or rotating this key without migrating encrypted credentials makes stored Panel and node tokens unusable. Never send it to the frontend or commit it.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

Recorded Phase 1 results and unrun acceptance checks are listed in [docs/validation.md](docs/validation.md).

## Wings and server setup

The administrator can register a Wings HTTPS origin with its token ID and token. The API encrypts the token with AES-256-GCM and never returns it to the browser. An explicit health check uses the Wings `GET /api/system` API with a backend-only bearer token, validates the response, and records the last result. The node screen never claims a node is online before that request succeeds.

Node registration and the Wings health-check contract are covered with a mocked API response; no real Wings host or credentials were available for end-to-end verification. Server provisioning, lifecycle operations, WebSocket console, file management, supported Egg catalog, and secure node setup automation are not implemented yet. No Wings node is bundled or implied to be available. Follow the [delivery roadmap](docs/roadmap.md) for implementation order. Upstream Wings, Yolks, and Egg licenses and attribution will be documented before any such artifacts are imported or redistributed.

Minecraft provisioning requires a Pterodactyl Panel in addition to Wings. Configure its HTTPS origin and an Application API token through the admin integration API. The current integration encrypts the token, checks the Panel node-list API, and can display a bounded Egg/Nest catalog when the token has node, nest, and Egg read permissions. It does not yet create servers. See [docs/pterodactyl-integration.md](docs/pterodactyl-integration.md). The contract is aligned with Panel v1.15.3; no live Panel was available for acceptance testing.

## Java runtimes

`GET /api/catalog/java-runtimes` returns the pinned Pterodactyl Yolks image validation record. Java 16, 17, 21, 22, and 25 images were started and their Java versions checked on AMD64; the image indexes advertise AMD64 and ARM64. Java 26 was unavailable at validation time. These records do not yet enable server provisioning: compatibility with individual Minecraft software/version combinations and ARM64 runtime startup remains unverified. See [docs/java-runtime-catalog.md](docs/java-runtime-catalog.md).

## Docker and VPS installation

Docker deployment, `docker-compose.yml`, VPS installer, HTTPS setup, update, backup, restore, and uninstall scripts are not implemented yet. There is no supported production installation command in this release. The planned one-click installer will provision a persistent SQLite file and must not overwrite an existing data directory without explicit confirmation. Do not run a remote installer command until a versioned installer has been published and its contents reviewed.

## API

### `GET /api/health`

Returns an API process-level liveness response:

```json
{
  "service": "nexora-api",
  "status": "running",
  "scope": "api-process",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "uptimeSeconds": 12
}
```

This endpoint is not a dependency readiness check and exposes no environment variables or credentials.

Authentication endpoints use same-origin `Origin` validation:

- `POST /api/auth/register` — create a `user` account when public registration is enabled.
- `POST /api/auth/login` — verify credentials, create a random opaque session, and return a CSRF token.
- `GET /api/auth/me` — return the authenticated account and refresh the CSRF cookie if needed.
- `POST /api/auth/logout` — revoke the session; requires the matching `x-csrf-token` header.
- `GET /api/admin/users` — paginated account list, restricted by the backend `users:read` permission.
- `PATCH /api/admin/users/:userId/status` — suspend or reactivate an account, restricted by `users:manage`; suspension revokes active sessions and creates an audit event.
- `GET /api/admin/nodes` — list safe node metadata, restricted by `nodes:read`; never returns the encrypted or plaintext token.
- `POST /api/admin/nodes` — register a node, restricted by `nodes:manage` and CSRF; requires HTTPS and the server-side encryption key.
- `POST /api/admin/nodes/:nodeId/check` — perform an authenticated Wings system API request and record the result, restricted by `nodes:manage` and CSRF.
- `GET /api/admin/integrations/pterodactyl` — read safe integration status, restricted by `integrations:manage`.
- `POST /api/admin/integrations/pterodactyl` — configure an HTTPS Panel origin and encrypted Application API token, restricted by `integrations:manage` and CSRF.
- `POST /api/admin/integrations/pterodactyl/check` — verify the Panel Application API node-list contract and record its status, restricted by `integrations:manage` and CSRF.
- `GET /api/admin/integrations/pterodactyl/catalog` — fetch a bounded Panel Nest/Egg metadata catalog, restricted by `integrations:manage`; requires Panel nest and Egg read permissions.

Passwords are hashed with Node.js `scrypt`; session bearer values are random, HttpOnly, SameSite=Strict cookies, and only SHA-256 token hashes are persisted. State-changing browser requests require the configured application Origin; authenticated mutations also require the session-bound double-submit CSRF token. Rate limits are currently in-memory and therefore per API process.

## Security

The API is intended to be the authorization boundary. UI visibility is not authorization. Panel and Wings outbound HTTPS requests reject DNS answers and literal IPs outside globally routable unicast ranges, and connect to a validated, pinned address to prevent DNS rebinding. Private-network endpoints are not currently supported. Keep Wings behind TLS and do not expose the Docker socket or Panel/Wings credentials to browser code. Security controls are not yet complete; this repository is not production-ready.

The SQLite database is a single-instance storage choice. Store it on a persistent local filesystem, include it in tested backups, and do not mount the same live database file into multiple API replicas.

Report security issues privately to the repository maintainers rather than publishing exploit details in a public issue.

## Licensing

Nexora Panel's original code is licensed under the MIT License; see [LICENSE](LICENSE). Third-party software and assets remain under their respective licenses. The current repository does not bundle Pterodactyl components, Yolks, or community Eggs. Any future import or redistribution must retain upstream notices and comply with each artifact's license and attribution requirements.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes should keep source code and interface text in English and must not introduce fake server metrics, unchecked privileged operations, or secrets.
