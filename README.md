# NORDVA · Retail Campaign Intelligence

Production-oriented synthetic proof of concept for a fictional Scandinavian retailer. Independent work; no affiliation or authorisation from H&M or another real retailer.

P01 foundation only. Feature work must wait for explicit owner approval. See [verification](docs/verification.md) for what actually passed and [full brief](docs/project-brief.md) for requirements.

## Local setup

```sh
nvm install
nvm use
npm ci
cp .env.example .env
# Replace local password placeholders in .env, then export matching DATABASE_URL.
docker compose --env-file .env up -d --wait
export DATABASE_URL='postgresql://retail:YOUR_LOCAL_PASSWORD@127.0.0.1:5432/retail'
npm run db:migrate
npm run verify:full
npm run dev
```

`npm run smoke` invokes a real Mastra workflow and offline mock agent, without credentials or paid calls. Browser at http://127.0.0.1:5173. `npm run verify` covers non-database checks. `npm run test:integration` requires real local PostgreSQL. Install browser once: `npx playwright install chromium`. All dependencies are exact and lockfile-backed.

## Resume development

```sh
npm run resume
```

Start a new coding-agent session in this repository and instruct it: “Read AGENTS.md and follow the deterministic execution loop from project state.” No chat history is required. `npm run resume -- --claim` atomically takes an exclusive local lock and persists the selected task; it never executes roadmap command strings. Keep it alive while working; release with Ctrl-C. A stale lock/active claim requires Git evidence and owner-authorised recovery. The agent follows acceptance criteria, runs explicit checks, records evidence and commits. Maximum three tasks and two repairs per run. Do not self-approve governance or the foundation gate.

No GitHub remote exists yet. CI files are prepared; no remote CI/branch protection/PR status is claimed. See [security](docs/security.md), [deployment](docs/deployment.md), [architecture](docs/architecture.md), [roadmap](state/roadmap.json), and [owner decisions](state/decisions-required.md).
