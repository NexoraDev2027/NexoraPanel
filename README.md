# Nexora Panel

Nexora Panel is an open-source project to build a self-hosted control plane for Minecraft servers and Discord bots. It is designed to manage workloads on Linux VPS or dedicated-server nodes through Pterodactyl Wings; the web application is not a game-server runtime and does not directly manage the host Docker socket.

> **Development status:** Nexora Panel is in Phase 1. The repository currently contains a responsive branded frontend foundation and a process-level API health endpoint. Authentication, persistence, Wings integration, provisioning, and production installation are not implemented yet. Do not use this version to host customer workloads.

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

For the current development foundation:

- Node.js 22 or newer
- npm 11 or newer

Production deployment requirements, including Linux distribution, CPU, RAM, disk, Docker, reverse proxy, and Wings compatibility, will be published after the installer and deployment topology are implemented and tested.

## Local development

```sh
npm install
cp .env.example .env
npm run dev:backend
```

Start the frontend in a second terminal:

```sh
npm run dev:frontend
```

The frontend defaults to `http://127.0.0.1:4000` for the backend rewrite. Override `NEXORA_API_URL` when the API is hosted elsewhere. The implemented health endpoint is `GET /api/health`; it reports API process liveness only and does not claim that a database, Redis, or Wings node is ready.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

Recorded Phase 1 results and unrun acceptance checks are listed in [docs/validation.md](docs/validation.md).

## Wings and server setup

Wings integration, node registration, secure credential storage, server provisioning, and supported Egg catalog are not implemented in Phase 1. No Wings node is bundled or implied to be available. Follow the [delivery roadmap](docs/roadmap.md) for implementation order. Upstream Wings, Yolks, and Egg licenses and attribution will be documented before any such artifacts are imported or redistributed.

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

## Security

The API is intended to be the authorization boundary. UI visibility is not authorization. Future node operations must be mediated by the backend, scoped to the requesting user and server, and executed by Wings with configured resource isolation. Do not expose the Docker socket or Wings credentials to browser code. Security controls are not yet complete; this repository is not production-ready.

Report security issues privately to the repository maintainers rather than publishing exploit details in a public issue.

## Licensing

Nexora Panel's original code is licensed under the MIT License; see [LICENSE](LICENSE). Third-party software and assets remain under their respective licenses. The current repository does not bundle Pterodactyl components, Yolks, or community Eggs. Any future import or redistribution must retain upstream notices and comply with each artifact's license and attribution requirements.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes should keep source code and interface text in English and must not introduce fake server metrics, unchecked privileged operations, or secrets.
