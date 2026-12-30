# Nexora Panel

Nexora Panel is an open-source project to build a self-hosted control plane for Minecraft servers and Discord bots. It is designed to manage workloads on Linux VPS or dedicated-server nodes through Pterodactyl Wings; the web application is not a game-server runtime and does not directly manage the host Docker socket.

> **Development status:** Nexora Panel is in Phase 2. The repository includes a responsive branded frontend, PostgreSQL-backed accounts/roles/sessions, and authentication/RBAC API foundations. Server provisioning, Wings integration, customer workload management, and production installation are not implemented yet. Do not use this version to host customer workloads.

## Project goals

- Java, Bedrock, and proxy server hosting, plus Discord bot hosting
- Backend-enforced authentication, role-based access, and server ownership
- Multiple Linux nodes connected through Pterodactyl Wings
- Isolated workloads with resource limits enforced by Wings and the host
- PostgreSQL persistence, Redis-backed jobs, monitoring, backups, and diagnostics
- Secure self-hosted deployment with tested installation and update procedures

## Architecture

The project is a TypeScript npm-workspaces monorepo:

```text
apps/
  frontend/   Next.js App Router UI
  backend/    Fastify REST API
docs/         Architecture and delivery roadmap
```

The browser calls `/api/*` through a same-origin Next.js rewrite. The API is intended to be the only component with database, Redis, and Wings credentials. PostgreSQL will hold durable application state; Redis will support ephemeral state and background work. Wings will manage containers on registered hosting nodes. See [docs/architecture.md](docs/architecture.md) and [docs/roadmap.md](docs/roadmap.md).

## Requirements

For the current development version:

- Node.js 22.12 or newer
- npm 11 or newer
- Docker Engine with Docker Compose v2 (for local PostgreSQL)

Production deployment requirements, including Linux distribution, CPU, RAM, disk, Docker, reverse proxy, and Wings compatibility, will be published after the installer and deployment topology are implemented and tested.

## Local development

```sh
umask 077
npm install
cp .env.example .env
npm run db:up
npm run db:migrate
npm run db:seed
```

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

The local Compose database uses a fixed development-only password and binds only to `127.0.0.1`; never reuse it in production. Public registration is disabled by default and can be enabled explicitly with `REGISTRATION_ENABLED=true`.
`TRUSTED_PROXIES` accepts a comma-separated list of trusted proxy IPs/CIDRs. Leave it empty unless the API is behind a proxy; in production, configure only the exact proxy addresses and ensure the proxy overwrites forwarded-IP headers.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

Recorded Phase 1 results and unrun acceptance checks are listed in [docs/validation.md](docs/validation.md).

## Wings and server setup

Wings integration, node registration, secure credential storage, server provisioning, and supported Egg catalog are not implemented yet. No Wings node is bundled or implied to be available. Follow the [delivery roadmap](docs/roadmap.md) for implementation order. Upstream Wings, Yolks, and Egg licenses and attribution will be documented before any such artifacts are imported or redistributed.

## Docker and VPS installation

Docker deployment, `docker-compose.yml`, VPS installer, HTTPS setup, update, backup, restore, and uninstall scripts are not implemented yet. There is no supported production installation command in this release. Do not run a remote installer command until a versioned installer has been published and its contents reviewed.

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

Passwords are hashed with Node.js `scrypt`; session bearer values are random, HttpOnly, SameSite=Strict cookies, and only SHA-256 token hashes are persisted. State-changing browser requests require the configured application Origin; authenticated mutations also require the session-bound double-submit CSRF token. Rate limits are currently in-memory and therefore per API process.

## Security

The API is intended to be the authorization boundary. UI visibility is not authorization. Future node operations must be mediated by the backend, scoped to the requesting user and server, and executed by Wings with configured resource isolation. Do not expose the Docker socket or Wings credentials to browser code. Security controls are not yet complete; this repository is not production-ready.

Report security issues privately to the repository maintainers rather than publishing exploit details in a public issue.

## Licensing

Nexora Panel's original code is licensed under the MIT License; see [LICENSE](LICENSE). Third-party software and assets remain under their respective licenses. The current repository does not bundle Pterodactyl components, Yolks, or community Eggs. Any future import or redistribution must retain upstream notices and comply with each artifact's license and attribution requirements.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes should keep source code and interface text in English and must not introduce fake server metrics, unchecked privileged operations, or secrets.
