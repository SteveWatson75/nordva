# Local development and future deployment

Use Node from .nvmrc (>=24.10 <25) and npm. `npm ci`, copy .env.example to .env and replace local placeholders, then `docker compose --env-file .env up -d --wait`. Compose binds PostgreSQL to loopback. Export DATABASE_URL in the shell or use Node's --env-file support for scripts; npm scripts do not auto-load .env. Run `npm run db:migrate`, `npm run verify:full`, and `npm run dev`. The Vite dashboard supports the synthetic inventory, draft, approval and measurement journey.

No deployment, paid infrastructure or remote publication exists. Shut down with `docker compose down` (data retained). `docker compose down -v` destroys synthetic local data; use only intentionally. Native PostgreSQL can be used for isolated verification when Docker is unavailable, with explicit DATABASE_URL.

The [enterprise readiness plan](enterprise-readiness.md) covers the integration, identity, security and operations gates for a supervised pilot.

## GitHub setup required from owner

Provide a destination and valid CODEOWNERS identity; upload branch and open scoped PR; require Foundation CI / verify and independently trusted governance check, review/owner approval, conversation resolution, no force push/deletion/bypass. Verify actual plan/settings before claiming protections. The local CODEOWNERS comments enforce nothing. Do not grant implementation permissions to AI reviewers. CI and read-only diff evidence are provided; AI review is disabled.
