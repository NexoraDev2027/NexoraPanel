# Delivery Roadmap

Work proceeds in dependency order. A phase is complete only after its implementation and relevant checks are recorded.

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Architecture, repository structure, project configuration, branding, and design system | Complete |
| 2 | SQLite schema/migrations, authentication, REST APIs, and backend-enforced permissions | Complete |
| 3 | Admin and customer panels connected to real APIs | In progress |
| 4 | Docker/Wings integration, node registration, and lifecycle operations | In progress |
| 5 | Minecraft software provisioning and validated runtime catalog | In progress |
| 6 | Discord bot deployment, environment secrets, and lifecycle management | Not started |
| 7 | Metrics, backups, logs, and diagnostics | Not started |
| 8 | Installer, Docker Compose deployment, updates, and recovery | Not started |
| 9 | CI, tests, image builds, and release automation | Not started |
| 10 | Security review, production documentation, and acceptance testing | In progress — blocked by phases 6–9 and live acceptance infrastructure |

## Phase 1 exit criteria

- A clean, pinned TypeScript monorepo baseline is installable and buildable.
- Nexora branding and responsive design foundation are in place.
- The UI displays the result of a real API process health request and does not invent server statistics.
- Architecture and delivery limits are documented.

## Phase 2 exit criteria

- SQLite migrations persist users, roles, permissions, sessions, and audit events.
- Account creation is opt-in; the initial administrator is created through a one-time CLI bootstrap.
- Passwords and session tokens are never stored in plaintext.
- Origin checks, session-bound CSRF, secure cookie options, login throttling, and backend RBAC are implemented.
- Database-backed tests prove normal users cannot access administrator APIs.

## Phase 3 current implementation

- Login and sign-out use the session and CSRF-protected Phase 2 API.
- The account dashboard loads the current user and roles from the authenticated API.
- The administrator account list reads live paginated data from the permission-protected API; direct page access by a non-admin is denied by the backend.
- Administrator account suspend/reactivate operations require `users:manage` and CSRF validation, revoke sessions when suspended, and record audit events.
- Customer server screens and the remaining account mutations are not implemented. Phase 3 remains in progress until customer and administrator operations have real backend APIs and focused tests.

## Phase 4 current implementation

- Administrators can register HTTPS Wings origins and token IDs through a protected API and node screen.
- Wings tokens are AES-256-GCM encrypted at rest with `WINGS_CREDENTIAL_ENCRYPTION_KEY`; plaintext credentials are never included in API responses.
- An authenticated `GET /api/system` check records the actual node response or an offline failure. The system response is schema-validated and bounded.
- SQLite is the application database, using a local persistent file. The panel supports one API instance while SQLite is active.
- No live Wings node has been tested. Phase 4 remains in progress until secure setup, server lifecycle/provisioning operations, and a real node acceptance test are complete.

## Phase 5 current implementation

- The API exposes a digest-pinned Java runtime validation catalog. Java 16, 17, 21, 22, and 25 images passed a constrained AMD64 `java -version` smoke test; the upstream Java 26 tag was not found.
- Java 16 and 22 are marked legacy/non-LTS. Java 25 is marked image-validated only after its image passed the smoke test.
- Administrators can store an encrypted Pterodactyl Panel Application API token and check the API's node-list response. The expected contract is aligned to Pterodactyl Panel v1.15.3; tests use a stub and no live Panel was available.
- The admin integration screen configures the Panel origin and token, displays backend-verified connection status, and can list a bounded Nest/Egg metadata catalog without exposing or executing installation scripts.
- Panel Egg discovery requires a token with nest/Egg read permissions; endpoint responses are limited to IDs, names, and Docker image labels.
- This Panel integration is a prerequisite only; no server is created by the current API. Runtime records are not enabled for provisioning. Compatibility across Paper, Purpur, Spigot, and Vanilla server versions, Eggs/install scripts, and Wings provisioning remain unimplemented.
- ARM64 manifests exist for the validated image tags, but ARM64 startup has not been tested.

## SQLite deployment requirement

The Phase 8 installer must create and protect a persistent data directory, set `DATABASE_URL` to the SQLite file inside it, run migrations before startup, and preserve the database across updates. It must refuse to overwrite existing database files without explicit user confirmation.

## Phase 10 current status

- The security review found and the implementation fixed an SSRF risk in administrator-configured Panel/Wings outbound URLs. Requests now reject non-public IPv4/IPv6 addresses, reject DNS answers containing any non-public address, pin the HTTPS connection to a validated DNS result, preserve TLS hostname verification, and reject redirects.
- Regression tests cover non-public IPv4/IPv6 ranges, mixed public/private DNS answers, and private literal targets.
- Phase 10 cannot be completed yet: Phases 6–9 are not implemented, no CI workflows or production installer/container deployment are present, and no live Panel/Wings node or fresh VPS acceptance environment was available.
