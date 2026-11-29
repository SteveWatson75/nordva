# Local development and future deployment

Use Node from .nvmrc (>=24.10 <25) and npm. `npm ci`, copy .env.example to .env and replace local placeholders, then `docker compose --env-file .env up -d --wait`. Compose binds PostgreSQL to loopback. Export DATABASE_URL in the shell or use Node's --env-file support for scripts; npm scripts do not auto-load .env. Run `npm run db:migrate`, `npm run verify:full`, and `npm run dev`. Vite dashboard has readiness information only.

No deployment, paid infrastructure or remote publication exists. Shut down with `docker compose down` (data retained). `docker compose down -v` destroys synthetic local data; use only intentionally. Native PostgreSQL can be used for isolated verification when Docker is unavailable, with explicit DATABASE_URL.

Before enterprise use: complete P11, establish identity/RBAC/market scopes, approved integration contracts, consent/residency controls, backups/restore exercise, least-privilege database roles, observability retention and incident ownership. Production is not a build flag.

## GitHub setup required from owner

Provide a destination and valid CODEOWNERS identity; upload branch and open scoped PR; require Foundation CI / verify and independently trusted governance check, review/owner approval, conversation resolution, no force push/deletion/bypass. Verify actual plan/settings before claiming protections. The local CODEOWNERS comments enforce nothing. Do not grant implementation permissions to AI reviewers. CI and read-only diff evidence are provided; AI review is disabled.
