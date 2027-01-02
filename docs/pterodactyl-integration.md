# Pterodactyl Panel Integration

Nexora uses Pterodactyl Panel's Application API for control-plane operations and Wings for node/container operations. A Wings URL and token alone cannot create a Panel server. The current implementation stores one Panel origin and Application API token, then checks connectivity using the Panel node-list endpoint.

## Requirements

- A reachable Pterodactyl Panel HTTPS origin.
- An Application API token with permission to read nodes for the current connection check.
- `WINGS_CREDENTIAL_ENCRYPTION_KEY` configured as a canonical base64-encoded 32-byte key.

Use the admin-only endpoints documented in the README to configure the origin and token, then trigger a connection check. The token is AES-256-GCM encrypted in SQLite, omitted from all API responses, and sent only by the backend as a bearer token. Back up the encryption key securely; losing it makes the stored credential unusable.

The connection check calls `GET /api/application/nodes?per_page=1`, rejects redirects and oversized responses, validates the Application API list shape, and records `ONLINE` only when the request and validation succeed. Failures are recorded as `OFFLINE` and returned as an error; they are not reported as successful health checks. The check returns only the total node count and does not expose Panel node details.

## Compatibility and limitations

The request/response contract was checked against Pterodactyl Panel v1.15.3 on 2027-01-02. Automated tests use a stubbed HTTP response; compatibility with a live Panel installation has not been verified.

This connection does not yet provision servers. Before provisioning is implemented, Nexora must validate the Panel's server-create contract, safe Egg/environment mapping, allocation ownership and capacity, failure/retry behavior, and server-to-Nexora ownership persistence. Do not treat a successful integration check as proof that any Minecraft server can be created.
