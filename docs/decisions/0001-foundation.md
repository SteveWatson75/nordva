# ADR 0001 — Local, deterministic foundation

Accepted for bootstrap on 2026-11-29, pending foundation review.

Use exact npm versions and lockfile, Node 24 LTS, TypeScript 6 supported by TypeScript ESLint (latest TypeScript 7 peer range conflicts). No forced peer resolution. Current stable Mastra was resolved from npm and API signatures inspected from installed declarations. Use supported `Agent`, `createMockModel` v2, `createStep`, `createWorkflow`, `.commit()`, `createRun()` and `.start()`; no invented APIs. SDK is used directly without requiring Mastra CLI/Studio for the offline smoke test.

PostgreSQL/Drizzle with dedicated Mastra schema; Compose is the intended local infrastructure. On this host the Docker daemon is unavailable, so verification uses an isolated native PostgreSQL 14 test cluster. CI targets PostgreSQL 17; that version must be verified in GitHub/Compose before claiming full environment parity.

No external model adapter in P01; offline mock can demonstrate a real SDK invocation without cost. The agent has no tools. Commercial strategy and approval are deliberately left to the later phases. Native telemetry/exporter replaces custom trace infrastructure. Deterministic evaluation fixtures will use Mastra scoring in P10.

Governance cannot be made tamper-proof solely by code in this repository. Owner-controlled GitHub settings and independently trusted checks remain an explicit external dependency. Foundation approval stops selection of feature tasks. No remote was supplied; keep work local and prepare a scoped commit, without creating an unrelated GitHub repository.

Sources consulted: [Mastra quickstart](https://mastra.ai/docs), [workflows](https://mastra.ai/docs/workflows/overview), [Agent reference](https://mastra.ai/reference/agents/agent), [PostgreSQL](https://mastra.ai/integrations/databases/postgresql), [observability](https://mastra.ai/docs/observability/overview), [evaluations](https://mastra.ai/docs/evals/overview). Registry and installed declarations are the compatibility evidence for this checkout.

The Drizzle Kit 0.31.11 transitive @esbuild-kit/core-utils dependency retains an obsolete esbuild range. A narrowly scoped npm override pins esbuild 0.25.12, beyond the GHSA-67mh-4wv8-2f99 affected range (<=0.24.2). Migration generation and full checks validate compatibility; do not remove the override until the upstream loader is replaced. npm audit after clean installation reports zero findings.
