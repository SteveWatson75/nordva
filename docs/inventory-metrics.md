# Inventory policy and metrics — P03-01

`src/domain/inventory/policy.ts` holds the explicit target-weeks policy and `src/domain/inventory/metrics.ts` computes deterministic inventory metrics over validated synthetic datasets (`RetailDataset`). There is no model, clock, network or database input: the dataset `asOf` date is the only time reference, so results are reproducible.

## Policy configuration

Every threshold is explicit configuration, never a model choice (docs/business-rules.md). `parseInventoryPolicy(unknown)` is the boundary and returns machine-readable issues.

- `velocityWindowWeeks` (integer, 1-52): lookback window of completed Monday-to-Monday UTC weeks ending before `asOf`. Default 8.
- `defaultTargetWeeks`, `categoryTargetWeeks`, `marketTargetWeeks`, `categoryMarketTargetWeeks`: target weeks of stock. Resolution order for a SKU/market pair is category:market, then category, then market, then the default; the resolved source is reported on every metric row. Not all products share one target: the defaults are knitwear 12, outerwear 16, basics 8 weeks (market defaults SE 12, DE 10, GB 10).
- `severityRatioThresholds` (`low < medium < high`): bands applied to `weeksOfStock / targetWeeks`. Default `1 / 1.5 / 2.5`.

## Metric definitions

One row per recorded inventory observation (SKU/market pair). Pairs without an inventory row produce no metric row: sparse stock is absence, not invented availability.

- `availableStockUnits` = `onHand - reserved`.
- `salesVelocityUnitsPerWeek` = mean weekly `unitsSold` over the observed window weeks. **Missing sales rows are missing data and never counted as zero units**; observed zero rows are real zeroes. `observedWeeks`/`missingWeeks` report coverage (`missingWeeks` counts window weeks the dataset reports elsewhere but not for this pair, capped by the dataset's calendar coverage).
- `weeksOfStock` = `availableStockUnits / velocity`; `null` when velocity is `null` (no data) or `0` (division by zero avoided — zero velocity is unbounded weeks).
- `targetStockUnits` = `round(targetWeeks * velocity)`; `null` without velocity.
- `excessInventoryUnits` = `max(0, availableStockUnits - targetStockUnits)`.
- `inventoryAgeDays` = whole days from `receivedAt` to `asOf`.
- `sellThroughRate` = `windowUnitsSold / (windowUnitsSold + availableStockUnits)`; `null` when there is no observed sales data or the denominator is zero.
- `overstockSeverity`: `unknown` without velocity, `none` with no stock, `high` for zero velocity with stock (any stock is unbounded weeks of supply), otherwise graded by the `weeksOfStock / targetWeeks` ratio against the configured bands.
- `estimatedInventoryValueMinor` = `availableStockUnits * unitCostMinor` (cost basis, integer minor currency units, net of tax).

## Explicit zero and missing handling

- Observed zero sales → velocity `0`, `weeksOfStock` `null`, `zero_velocity` flag; stock with zero sales grades `high` because weeks of supply are unbounded.
- Missing sales rows → `missing_sales_data` flag (any gap in the window); with no observed weeks at all, velocity/target/excess/sell-through are `null` and severity is `unknown` instead of silently treating the gap as zero demand.
- Zero stock → `no_stock` flag, severity `none`, value `0`; `weeksOfStock` is `null` when velocity is also zero (0/0 is undefined, never a fake zero).

These semantics are asserted in `tests/unit/inventory-metrics.test.ts`, including a check against the P02-03 `zero_sales` scenario contract; ranked candidates and explanations are P03-02.

## Ranked campaign candidates (P03-02)

`src/domain/inventory/ranking.ts` turns metric rows into ranked campaign candidates with machine-readable evidence and bounded explanations.

- Qualification: a pair becomes a candidate only when it has stock and `overstockSeverity` is `low`, `medium` or `high` with positive excess. Everything else is excluded with a machine-readable reason: `not_overstocked` (high stock with high demand is never a candidate), `insufficient_data` (missing sales data), or `no_stock`.
- Deterministic priority order: severity (high > medium > low), then excess value at cost, then weeks of stock (unbounded first), then `skuId`/`marketId`. Ranks are 1..n after this sort; identical inputs always produce identical output.
- Evidence codes are a closed enum with numeric metrics and bounded detail: `excess_inventory`, `weeks_of_stock`, `zero_velocity`, `missing_sales_data`, `inventory_value_at_risk`. Zero-velocity candidates carry `zero_velocity` and never a fabricated `weeks_of_stock`.
- The explanation string is rendered deterministically from the same values; strings are bounded data, never executable instructions.

The P02-03 scenario expectations (`must_classify_overstock`, `must_not_classify_overstock`, `must_handle_zero_sales_safely`) are the acceptance targets for this output; P03-03 asserts them as regression tests.

## Regression fixtures (P03-03)

`tests/unit/inventory-regression.test.ts` pins the P03 engines against the full P02-03 difficult-scenario contract and closes the P03 acceptance criteria:

- Every scenario expectation is checked at the inventory layer. `must_classify_overstock`, `must_not_classify_overstock`, `must_handle_zero_sales_safely` and `must_flag_incomplete_sizes` are asserted against `computeInventoryMetrics`/`rankCampaignCandidates`; the P04-owned expectations (`must_flag_stale_inventory`, `must_reject_commercial_option`, `must_reject_record`) assert that quarantined records never enter analysis and that the dataset still carries the facts the later commercial rejections rely on.
- Exact metric values (target weeks and source, available stock, velocity, weeks of stock, target/excess, severity) are pinned for every scenario pair.
- The zero/missing input matrix: observed zeroes, zeroes with window gaps, partial window coverage, no sales rows, zero stock, reserved equal to on-hand, zero stock with zero sales and missing price rows.
- Category/market policy boundaries: the full category:market resolution matrix across layered policy shapes, distinct per-category and per-market defaults, end-to-end override application, severity grading exactly at the band edges, and policy-schema limit rejection.
- Invariants over every scenario dataset: each inventory row lands in exactly one machine-readable outcome (candidate or closed-enum exclusion), ranks stay 1..n, identical input is byte-identical, and no numeric field is NaN or Infinity.

Local result on 2026-11-30 (P03-03): `npm run verify:full` passed with 77 unit tests (13 inventory regression tests), one PostgreSQL 14.4 integration test and one Chromium test; dependency audit reported zero vulnerabilities.

Local result on 2026-11-30 (P03-02): `npm run verify:full` passed with 64 unit tests (6 inventory ranking tests), one PostgreSQL 14.4 integration test and one Chromium test; dependency audit reported zero vulnerabilities.

Local result on 2026-11-29: `npm run verify:full` passed with 58 unit tests (9 inventory policy/metric tests), one PostgreSQL 14.4 integration test and one Chromium test; dependency audit reported zero vulnerabilities.
