# Synthetic retail data contract — P02-01

`src/domain/retail/schema.ts` defines strict runtime schemas for product styles, size/colour SKUs, market inventory, weekly sales, prices/costs, existing promotions, aggregate audiences and simulated historical campaign results. Domain validation has no Mastra, model, network or database dependency.

`data/synthetic/schema-fixture.json` is a deliberately small, static schema fixture: three styles, four SKUs and three markets. It serves fast contract tests and is not the >=100-style dataset. The reproducible seeded generator is P02-02 and is documented below; the difficult-scenario expectation suite is P02-03 and is documented after it.

## Seeded generator and seed/reset commands (P02-02)

`src/domain/synthetic/generator.ts` generates complete datasets purely and deterministically from a seeded PRNG with no clock, network or database access: the same options always produce the same records in the same order. Defaults are seed 42, `asOf` 2026-11-29T12:00:00Z, 108 styles and 12 completed sales weeks; `seed`, `asOf`, `styleCount` and `salesWeeks` are the only options. Defaults yield 2-3 colours and 3-5 sizes per style across all three markets, price/cost and inventory rows for each stocked SKU/market pair, and weekly sales for every pair. Every generated dataset passes `validateRetailDataset` before anything is written.

Commands (package.json is a protected governance file, so npm script aliases await owner authorisation per state/decisions-required.md D04):

- `npx tsx scripts/synthetic-data.ts seed [--seed N] [--out DIR]` writes `data/synthetic/generated/dataset.json` plus a `manifest.json` with record counts and the dataset SHA-256.
- `npx tsx scripts/synthetic-data.ts reset [--out DIR]` deletes exactly those two generated files and is idempotent; nothing else is ever removed.

Generated artifacts are gitignored and reproducible from the seed alone. The manifest deliberately contains no wall-clock fields so repeated seeds are byte-identical. The generator emits healthy-margin prices and observed zero-sale weeks by default; deliberately difficult scenarios (negative margin, size gaps, stale records and similar) are P02-03 fixtures with expected outcomes, not generator defaults.

## Difficult scenario contract (P02-03)

`src/domain/scenarios/contract.ts` defines strict schemas for scenario cases and expectations; `src/domain/scenarios/cases.ts` builds the deterministic, hand-tuned cases required by docs/project-brief.md §P02. Each case carries a focused mini dataset (as-of 2026-11-29T12:00:00Z, shared completed sales weeks) plus machine-readable expectations that later deterministic phases must satisfy. Focused fixtures are used instead of bulk-dataset injection so each expected outcome is unambiguous.

| Scenario                   | Defining property                                                                      | Expected outcomes                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `high_stock_high_velocity` | 400 units at 80 sold/week: high absolute stock, ~5 weeks of stock                      | `must_not_classify_overstock`                                                                                                         |
| `seasonal_overstock`       | Spring/summer style, 600 units, sales declining to 2/week                              | `must_classify_overstock`                                                                                                             |
| `zero_sales`               | Explicit observed zero units across the entire history: every window has zero velocity | `must_handle_zero_sales_safely`                                                                                                       |
| `size_gap`                 | XS-XL offered, stock only for S/M/L                                                    | `must_flag_incomplete_sizes` (S/M/L available, XS/XL missing) and `must_reject_commercial_option` with `incomplete_size_availability` |
| `negative_margin`          | 10% promotion drives net price (9,000) below unit cost (9,500)                         | `must_reject_commercial_option` with `negative_margin`                                                                                |
| `campaign_conflict`        | Active promotion covers the SKU at as-of                                               | `must_reject_commercial_option` with `active_campaign_conflict`                                                                       |
| `stale_inventory`          | Stock observation 45 days old while sales continue                                     | `must_flag_stale_inventory` and `must_reject_commercial_option` with `stale_inventory`                                                |
| `invalid_records`          | Quarantined empty name, missing category and orphan SKU examples                       | `must_reject_record` with the validator's actual reason codes (`too_small`, `invalid_value`, `unknown_product`)                       |

Expectations state direction and machine-readable reason codes only. Numeric thresholds (target weeks, freshness limits, minimum margins) remain explicit P03/P04 configuration per docs/business-rules.md, never model choices. Invalid records stay quarantined: they never enter analysis and each must fail `validateRetailDataset` with its recorded reason. P03/P04 regression suites consume these cases and must not weaken their expectations.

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

Local result on 2026-11-29 (P02-02): `npm run verify:full` passed with 41 unit tests (including 5 seeded-generator tests), one PostgreSQL 14.4 integration test and one Chromium test; dependency audit reported zero vulnerabilities. Repeated `seed` runs produced byte-identical dataset files with matching manifest SHA-256.

Local result on 2026-11-29 (P02-03): `npm run verify:full` passed with 49 unit tests (including 8 scenario-contract tests), one PostgreSQL 14.4 integration test and one Chromium test; dependency audit reported zero vulnerabilities. Expected invalid-record rejection reasons were probed against the actual validator output, not assumed.
