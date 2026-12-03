# Verification and evaluation strategy

Normal CI is deterministic and offline. Foundation tests invoke the actual Mastra SDK with its v2 mock, validate state graph and fail-closed policy, migrate a real PostgreSQL database twice, exercise Drizzle round trips, initialise Mastra PostgreSQL tables and run browser smoke checks. Integration tests require DATABASE_URL and fail rather than silently skip. Full workflow resume/crash semantics arrive in P06.

P10 adds a versioned corpus covering all categories from the brief. Critical commercial/security cases require 100% pass; do not average away a bypass. Deterministic schema/claim checks first. Brand/relevance quality needs human assessment; any model judge is fallible. Track prompt/model/dataset versions, usage, estimated cost, calls and failure counts with supported Mastra scoring/tracing. Report latency p50/p95 only with sample count and sufficient samples. No real-model evaluations execute in CI. An optional manually approved run must have a finite approved budget and fail-closed accounting before it is enabled.

The foundation-v1 scorer in evals/foundation.ts uses Mastra createScorer with Zod input/output and deterministic exact-contract assertions. It is a setup check, not a claim of campaign quality or a P10 baseline.

The campaign grounding cases in `evals/campaign-grounding.ts` run offline in the unit suite. They cover invented products, audiences, claims and history, disallowed discounts and instruction-like output. Companion tests exercise scoped tool calls and commercial revalidation after stock changes.
