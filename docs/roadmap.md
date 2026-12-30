# Delivery Roadmap

Work proceeds in dependency order. A phase is complete only after its implementation and relevant checks are recorded.

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Architecture, repository structure, project configuration, branding, and design system | Complete |
| 2 | PostgreSQL schema/migrations, authentication, REST APIs, and backend-enforced permissions | Complete |
| 3 | Admin and customer panels connected to real APIs | Not started |
| 4 | Docker/Wings integration, node registration, and lifecycle operations | Not started |
| 5 | Minecraft software provisioning and validated runtime catalog | Not started |
| 6 | Discord bot deployment, environment secrets, and lifecycle management | Not started |
| 7 | Metrics, backups, logs, and diagnostics | Not started |
| 8 | Installer, Docker Compose deployment, updates, and recovery | Not started |
| 9 | CI, tests, image builds, and release automation | Not started |
| 10 | Security review, production documentation, and acceptance testing | Not started |

## Phase 1 exit criteria

- A clean, pinned TypeScript monorepo baseline is installable and buildable.
- Nexora branding and responsive design foundation are in place.
- The UI displays the result of a real API process health request and does not invent server statistics.
- Architecture and delivery limits are documented.

## Phase 2 exit criteria

- PostgreSQL migrations persist users, roles, permissions, sessions, and audit events.
- Account creation is opt-in; the initial administrator is created through a one-time CLI bootstrap.
- Passwords and session tokens are never stored in plaintext.
- Origin checks, session-bound CSRF, secure cookie options, login throttling, and backend RBAC are implemented.
- Database-backed tests prove normal users cannot access administrator APIs.
