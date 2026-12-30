# Contributing

## Development requirements

- Node.js 22.12 or newer
- npm 11 or newer
- A persistent writable directory for the SQLite file

## Local setup

```sh
umask 077
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
```

Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in the ignored `.env` file and run `npm run db:create-admin` to create the first administrator.

Start the API:

```sh
npm run dev:backend
```

In a second terminal:

```sh
npm run dev:frontend
```

The frontend is served by Next.js and proxies `/api/*` to the backend configured by `NEXORA_API_URL`. The health endpoint reports API process liveness only; it is not a platform readiness check. Local development uses a SQLite file configured by `DATABASE_URL`; test files must remain ignored and must not be committed.

## Before opening a pull request

Run the checks relevant to your change:

```sh
npm run typecheck
npm test
npm run build
```

Keep application text and code identifiers in English. Never add real secrets, Wings credentials, or customer data to the repository. New integrations must enforce authorization in the backend and must not expose the Docker socket to public-facing services.
