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

Validated on 2026-12-30 with the same Node/npm toolchain and a real PostgreSQL 17.5 Alpine development container.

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

## Not validated

The following are not yet implemented or were not claimed as passing: Redis-backed multi-instance rate limiting, email verification/password recovery, admin account mutation APIs, node registration/Wings connectivity, server provisioning, Egg installations, bot deployments, console streaming, file management, backups, restore, metrics, production Docker Compose/installer, HTTPS deployment, GitHub Actions, published images, and full production security review.
