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

These semantics are asserted in `tests/unit/inventory-metrics.test.ts`, including a check against the P02-03 `zero_sales` scenario contract. P03-03 will run the full scenario regression suites; ranked candidates and explanations are P03-02.

Local result on 2026-11-29: `npm run verify:full` passed with 58 unit tests (9 inventory policy/metric tests), one PostgreSQL 14.4 integration test and one Chromium test; dependency audit reported zero vulnerabilities.
