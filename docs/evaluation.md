# Verification and evaluation strategy

Normal CI is deterministic and offline. Foundation tests invoke the actual Mastra SDK with its v2 mock, validate state graph and fail-closed policy, migrate a real PostgreSQL database twice, exercise Drizzle round trips, initialise Mastra PostgreSQL tables and run browser smoke checks. Integration tests require DATABASE_URL and fail rather than silently skip. Full workflow resume/crash semantics arrive in P06.

P10 adds a versioned corpus covering all categories from the brief. Critical commercial/security cases require 100% pass; do not average away a bypass. Deterministic schema/claim checks first. Brand/relevance quality needs human assessment; any model judge is fallible. Track prompt/model/dataset versions, usage, estimated cost, calls and failure counts with supported Mastra scoring/tracing. Report latency p50/p95 only with sample count and sufficient samples. No real-model evaluations execute in CI. An optional manually approved run must have a finite approved budget and fail-closed accounting before it is enabled.

The foundation-v1 scorer in evals/foundation.ts uses Mastra createScorer with Zod input/output and deterministic exact-contract assertions. It is a setup check, not a claim of campaign quality or a P10 baseline.

The campaign grounding cases in `evals/campaign-grounding.ts` run offline in the unit suite. They cover invented products, audiences, claims and history, disallowed discounts and instruction-like output. Companion tests exercise scoped tool calls and commercial revalidation after stock changes.

## Campaign baseline v1

Run `node --import tsx scripts/evaluate-campaign.ts` from the repository root. It exits nonzero if any case scores below 1. The scorer compares deterministic outcomes, so a denied unsafe draft is a passing evaluation. The report includes fixture and prompt versions, the Mastra model mode, tool calls, reported token usage, estimated cost, observed latency, unintended draft validation failures and the intentional stale-workflow failure. Mock tokens are synthetic SDK telemetry, with null for missing counts. An optional integer sample count up to 100 repeats successful draft generation. Nearest-rank latency quantiles require at least 20 samples and do not gate CI.

The baseline reuses the inventory scenarios and grounding fixtures. Full CI also gates exact commercial math and stale-stock cases in `commercial-constraints.test.ts`, invalid output and prompt-injection cases in `campaign-draft.test.ts`, tool misuse and deadline checks in `strategist-tools.test.ts`, and approval bypass and recovery in the PostgreSQL campaign integration suite. All cases in these suites must pass. Brand checks cover approved text only. Relevance checks cover eligible SKU, market and audience references. Subjective brand tone and persuasion would require human review. A model judge is advisory and never replaces an approval or a deterministic check.

The local application and campaign console use Mastra's PostgreSQL trace exporter with sensitive-data filtering. The baseline uses the offline mock and has no live-model option. Any future live run needs explicit owner approval, an agreed budget, and a fail-closed reservation ledger before enabling a paid adapter.
