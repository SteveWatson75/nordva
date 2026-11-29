# Synthetic retail data contract — P02-01

`src/domain/retail/schema.ts` defines strict runtime schemas for product styles, size/colour SKUs, market inventory, weekly sales, prices/costs, existing promotions, aggregate audiences and simulated historical campaign results. Domain validation has no Mastra, model, network or database dependency.

`data/synthetic/schema-fixture.json` is a deliberately small, static schema fixture: three styles, four SKUs and three markets. It is not the >=100-style dataset. The seeded generator and seed/reset commands are P02-02; the full difficult-scenario expectation suite is P02-03. Neither task is represented as complete by this change.

## Assumptions

- All records are fictional and labelled synthetic; campaign history is labelled simulated. Audiences contain aggregate segment descriptions and counts, with no individual customer rows. Strict unknown-field rejection prevents accidentally adding customer lists. A synthetic label is provenance metadata, not a mechanism that detects arbitrary personal data hidden in free text. Do not ingest real personal data.
- Initial markets: SE/SEK, DE/EUR and GB/GBP. This small explicit policy is a fixture assumption, not a claim about a real retailer. Currency must match each market and no FX conversion is implicit.
- Money is safe integer minor currency units, net of tax. Price must be positive; costs and revenue cannot be negative. Recorded gross profit may be negative. Prices exceeding cost are not a schema requirement: P04 must explicitly reject unprofitable commercial options.
- Quantities are safe non-negative integers. Reserved stock cannot exceed on-hand stock. Inventory receipt must not follow its observation; observation must not follow dataset `asOf`. Old inventory remains structurally valid so freshness can be assessed by the commercial engine.
- Weekly sales use completed Monday-to-Monday UTC weeks. Returns belong to the same reported sales cohort, with unitsReturned <= unitsSold. This is an explicit simplifying synthetic assumption; production integrations need a richer return model. Missing sales rows mean missing data, whereas zero units means an observed zero. The fixture includes explicit zero sales.
- Each SKU references an existing product; style/size/colour combinations are unique. Inventory and prices have one row per SKU/market; sales have one row per SKU/market/week. Each stock/sales pair needs a price record. Sparse stock across sizes is permitted, rather than filled with invented availability.
- Product release dates are no later than `asOf`. Promotions may be active or scheduled. Historical results must end by `asOf`, have valid funnel/cohort counts, and reference an audience in the same market. A sale conversion may include multiple units.
- Eligibility is represented explicitly per product/market. All market and SKU references are checked, including promotions and historical results. Current eligible-market attributes are used for this synthetic historical fixture; a future production adapter needs versioned historical eligibility.
- Discount basis points range from 0 to 10000 structurally. This range is not commercial permission. Margin limits, permitted channels, freshness thresholds, promotion conflicts and inventory classifications remain P03/P04 responsibilities. No campaign execution or approval feature is added here.

## Validation boundary

Call `validateRetailDataset(unknown)` before consuming data. Failures return paths, machine-readable reasons and messages without echoing payloads. Duplicate keys, orphan references, currency mismatch, impossible observations and incomplete sales weeks are rejected. Strings are bounded data and must never be treated as executable instructions or trusted HTML.

`data/synthetic/quarantined-fixtures.json` holds intentionally invalid records with expected issue paths. It is separate from the canonical dataset and is only consumed by negative tests. No invalid example is silently admitted to analysis.

Verification: `npm run verify` includes the unit contract suite. Normal tests and CI require no model calls, personal data or external campaign writes.

Local result on 2026-11-29: `npm run verify:full` passed with 36 unit tests, one PostgreSQL integration test and one essential browser test; dependency audit reported zero vulnerabilities. The local database version was PostgreSQL 14.4. GitHub CI and task review status are recorded in state/progress.md, separately from local evidence.
