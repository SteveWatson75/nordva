# NORDVA · Retail Campaign Intelligence

Production-oriented synthetic proof of concept for a fictional Scandinavian retailer. Independent work; no affiliation or authorisation from H&M or another real retailer.

P01 foundation approved on 2026-11-29. Development continues from the persisted roadmap in bounded runs. See [verification](docs/verification.md) for what actually passed and [full brief](docs/project-brief.md) for requirements.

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

## Demonstration and handover

Use the [five-minute demo guide](docs/demo-handover.md) for seed and reset commands, a rehearsed browser walkthrough, the architecture and pilot limitations.

## Resume development

```sh
npm run resume
```

Start a new coding-agent session in this repository and instruct it: “Read AGENTS.md and follow the deterministic execution loop from project state.” No chat history is required. `npm run resume -- --claim` atomically takes an exclusive local lock and persists the selected task; it never executes roadmap command strings. Keep it alive while working; release with Ctrl-C. A stale lock/active claim requires Git evidence and owner-authorised recovery. The agent follows acceptance criteria, runs explicit checks, records evidence and commits. Maximum three tasks and two repairs per run. Do not self-approve governance or the foundation gate.

GitHub destination: [SteveWatson75/nordva](https://github.com/SteveWatson75/nordva). Feature changes use scoped pull requests. See state/progress.md for current CI evidence; repository protections remain owner-controlled and are not implied by these files. See [security](docs/security.md), [deployment](docs/deployment.md), [architecture](docs/architecture.md), [roadmap](state/roadmap.json), and [owner decisions](state/decisions-required.md).

The P02-01 [retail data contract](docs/retail-data.md) includes a small canonical fixture and separately quarantined invalid records. The 100-style generator remains a later roadmap task.

The local dashboard can generate a campaign draft for a selected SKU, review its commercial impact, approve or reject it, and record a simulated execution. Campaign controls require the migrated local PostgreSQL database and the Vite development server. The review endpoint accepts only same-origin requests over loopback. Its reviewer represents the local demo operator. It is not a production authentication integration.
