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
| Node schema migration | Passed | Applied `20261230120300_phase4_nodes` with `npm run db:migrate` |
| Node API/RBAC/credential storage | Passed | Backend SQLite tests verify permission denial, HTTPS-only registration, AES-GCM credential encryption, and credentials omitted from responses |
| Wings health API contract | Passed with a stub | Tests verify authenticated `GET /api/system` request handling, response validation, status recording, and a failed check returning 502/OFFLINE |
| TypeScript | Passed | `npm run typecheck` |
| Full build and tests | Passed | `npm test` passed 14 backend tests (frontend has 0 tests); `npm run build` built backend and frontend including `/admin/nodes` |
| Live Wings connectivity | Not run | No real Wings node or node credentials were supplied |

## Not validated

The following are not yet implemented or were not claimed as passing: Redis-backed multi-instance rate limiting, email verification/password recovery, remaining admin account mutations, real Wings node setup/connectivity, server provisioning and lifecycle, Egg installations, bot deployments, console streaming, file management, backups, restore, metrics, production Docker Compose/installer, HTTPS deployment, GitHub Actions, published images, and full production security review.
