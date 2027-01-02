# Validation Record

## Phase 1

Validated on 2026-12-30 with Node.js 26.13.1 and npm 11.20.0.

| Check | Result | Evidence |
| --- | --- | --- |
| Dependency install | Passed | `npm install` completed |
| TypeScript | Passed | `npm run typecheck` |
| Backend test | Passed | `npm test` ran the API health endpoint test (1 passed) |
| Frontend tests | No tests implemented | The frontend test command found 0 tests |
| Production build | Passed | `npm run build` built the Fastify API and Next.js frontend |
| Dependency audit | Passed | `npm audit` reported 0 vulnerabilities |
| HTTP smoke test | Passed | Production API and frontend started; `/api/health` returned the API response through the frontend rewrite; `/` returned the Nexora page |
| Patch whitespace | Passed | `git diff --check` |

## Phase 2

Historically validated on 2026-12-30 with the same Node/npm toolchain and a real PostgreSQL 17.5 Alpine development container before the project selected SQLite.

| Check | Result | Evidence |
| --- | --- | --- |
| Prisma client and migration | Passed | Generated Prisma Client 7.10.1; applied `20261230113724_phase2_identity` to PostgreSQL |
| RBAC seed | Passed | `npm run db:seed` completed; repeatable upserts/create-many operations |
| TypeScript | Passed | `npm run typecheck` |
| Backend integration tests | Passed | 11 tests against PostgreSQL: registration gating/validation, password hashing, bootstrap guard, login/session, CSRF, Origin, secure cookie flags, rate limits, and RBAC |
| Production build | Passed | Backend and Next.js frontend built successfully |
| Dependency audit | Passed | `npm audit` reported 0 vulnerabilities after pinning patched Prisma transitive dependencies |
| Production HTTP smoke test | Passed | API returned health 200; registration returned 403 when disabled; unauthenticated admin API returned 401 |
| Database cleanup | Passed | Test-created users, sessions, and audit rows were removed; database had 0 users/sessions/audit events after the test run |

Those PostgreSQL migration files were replaced by the current SQLite baseline because this project has not published a production installer. The baseline does not convert an existing PostgreSQL database.

## Phase 3 (in progress)

Validated on 2026-12-30.

| Check | Result | Evidence |
| --- | --- | --- |
| Frontend TypeScript | Passed | `npm run typecheck` |
| Frontend production build | Passed | `npm run build --workspace @nexora/frontend`; generated `/login`, `/dashboard`, and `/admin/users` routes |
| Frontend test command | No tests implemented | `npm run test --workspace @nexora/frontend` found 0 tests |
| Account suspension API | Passed | SQLite integration test verifies RBAC, CSRF, self-suspension rejection, session revocation, audit data, and reactivation |
| Browser/API end-to-end | Not run | Requires a running SQLite-backed API and browser session; do not infer acceptance from compilation |

## Phase 4 (in progress)

Validated on 2026-12-30 with a local SQLite database file.

| Check | Result | Evidence |
| --- | --- | --- |
| Fresh SQLite migration | Passed | Applied `20261230121800_initial_sqlite` to a new SQLite file with `npm run db:migrate` |
| Node API/RBAC/credential storage | Passed | Backend SQLite tests verify permission denial, HTTPS-only registration, AES-GCM credential encryption, and credentials omitted from responses |
| Wings health API contract | Passed with a stub | Tests verify authenticated `GET /api/system` request handling, response validation, status recording, and a failed check returning 502/OFFLINE |
| TypeScript | Passed | `npm run typecheck` |
| Full build and tests | Passed | `npm test` passed 14 backend tests (frontend has 0 tests); `npm run build` built backend and frontend including `/admin/nodes` |
| Live Wings connectivity | Not run | No real Wings node or node credentials were supplied |

## Phase 5 (in progress)

Validated on 2026-12-30 using Docker Engine on Linux AMD64.

| Check | Result | Evidence |
| --- | --- | --- |
| Java 16, 17, 21, 22, and 25 image tags | Passed | GHCR image indexes found; each advertises AMD64 and ARM64 manifests |
| Java runtime startup | Passed on AMD64 | Each digest-pinned image started in a network-disabled, read-only, resource-limited container and printed the expected major version |
| Java 26 image | Unavailable | `ghcr.io/pterodactyl/yolks:java_26` returned not found; catalog leaves it unavailable |
| Runtime API and catalog invariants | Passed | Added `GET /api/catalog/java-runtimes` and tests for digest pinning, architecture evidence, support status, and unavailable Java 26 |
| Pterodactyl Panel API contract | Passed with a stub | Encrypted-token integration test checks the `GET /api/application/nodes?per_page=1` request, safe response, status recording, and failure handling |
| Panel Nest/Egg catalog | Passed with a stub | Validates `include=eggs`, returns only IDs/names/Docker image labels, omits embedded scripts, and enforces RBAC |
| Backend test suite | Passed | 19 tests passed; the frontend test command currently finds 0 tests |
| TypeScript and production build | Passed | `npm run typecheck` and `npm run build`, including the `/admin/integrations` route |
| SSRF target validation | Passed | Outbound Panel/Wings client blocks private/reserved IPv4/IPv6 ranges, rejects mixed public/private DNS answers, and pins the resolved public IP |
| Pterodactyl live connection | Not run | No real Panel origin or Application API token was supplied |
| Minecraft software compatibility and provisioning | Not run | Software/version compatibility and Wings server provisioning are not implemented |
| ARM64 Java startup | Not run | Manifest presence was verified; runtime execution was tested only on AMD64 |

## Not validated

The following are not yet implemented or were not claimed as passing: Redis-backed multi-instance rate limiting, email verification/password recovery, remaining admin account mutations, real Wings node setup/connectivity, Minecraft server-version compatibility, server provisioning and lifecycle, Egg installations, bot deployments, console streaming, file management, backups, restore, metrics, production Docker Compose/installer, HTTPS deployment, GitHub Actions, published images, ARM64 runtime startup, and a complete production security audit.

## Phase 10 (in progress; blocked)

Validated on 2027-01-02.

| Check | Result | Evidence |
| --- | --- | --- |
| Security review | Finding fixed | One medium SSRF issue in administrator-configured Panel/Wings endpoints was fixed by globally routable address validation, rejecting mixed DNS answers, and pinning the outbound TLS connection to the validated IP |
| SSRF regression tests | Passed | Unit tests reject loopback/private/link-local/reserved IPv4/IPv6 addresses, mixed public/private DNS results, private literal targets, and DNS lookup timeout |
| Fresh SQLite migrations | Passed | Both checked-in migrations applied to a new local SQLite database |
| TypeScript and backend tests | Passed | `npm run typecheck`; 24 backend tests passed (the frontend test command currently finds 0 tests) |
| Production build | Passed | `npm run build` built the Fastify backend and Next.js frontend |
| Production API smoke test | Passed | Started the built API with `NODE_ENV=production`; `GET /api/health` returned HTTP 200 |
| Local browser/API authentication flow | Passed | On a fresh SQLite file, created a temporary admin; browser login loaded the dashboard, live admin user list, and Panel integration page; logout revoked the session and a protected route redirected to login |
| Dependency audit | Passed | `npm audit --audit-level=low` reported 0 vulnerabilities |
| GitHub Actions | Not run | Repository has no workflow files configured |
| End-to-end production acceptance | Blocked | Phases 6–9 remain incomplete; no production installer, Docker Compose deployment, real Panel/Wings credentials, or fresh VPS acceptance environment is available |

Phase 10 is not complete and the product is not production-ready. See [docs/roadmap.md](roadmap.md) for phase dependencies and remaining scope.
