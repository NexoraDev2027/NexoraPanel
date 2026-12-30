# Contributing

## Development requirements

- Node.js 22 or newer
- npm 11 or newer

## Local setup

```sh
npm install
cp .env.example .env
npm run dev:backend
```

In a second terminal:

```sh
npm run dev:frontend
```

The frontend is served by Next.js and proxies `/api/*` to the backend configured by `NEXORA_API_URL`. The current health endpoint reports API process liveness only; it is not a platform readiness check.

## Before opening a pull request

Run the checks relevant to your change:

```sh
npm run typecheck
npm test
npm run build
```

Keep application text and code identifiers in English. Never add real secrets, Wings credentials, or customer data to the repository. New integrations must enforce authorization in the backend and must not expose the Docker socket to public-facing services.
