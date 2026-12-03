import { createHash } from 'node:crypto';
import { z } from 'zod';
import { marketSchema, type RetailDataset } from '../retail/schema.js';
import { createSeededRandom } from '../synthetic/generator.js';
import type { CampaignDraft } from './draft.js';

const count = z.number().int().nonnegative();
const cohortSchema = z.strictObject({
  startingUnits: count,
  visits: count,
  unitsSold: count,
  unitsReturned: count,
  inventoryReduction: count,
  netRevenueMinor: count,
  grossProfitMinor: z.number().int(),
  expenditureMinor: count,
  conversionBps: count,
  returnBps: count,
  sellThroughBps: count,
});
export const campaignMeasurementSchema = z.strictObject({
  version: z.literal(1),
  resultType: z.literal('simulated'),
  currency: marketSchema.shape.currency,
  treatment: cohortSchema,
  control: cohortSchema,
  estimatedIncrementalUnits: z.number().int(),
});

type Cohort = z.infer<typeof cohortSchema>;
const basisPoints = (numerator: number, denominator: number) =>
  denominator === 0 ? 0 : Math.round((numerator / denominator) * 10_000);

export function measureSimulatedCampaign(
  runKey: string,
  draft: CampaignDraft,
  snapshot: RetailDataset,
  spendMinor: number,
) {
  const market = snapshot.markets.find((row) => row.id === draft.marketId);
  if (!market) throw new Error('Measurement requires a market');
  const seed = createHash('sha256').update(runKey).digest().readUInt32BE();
  const random = createSeededRandom(seed);
  const empty = (): Cohort => ({
    startingUnits: 0,
    visits: 0,
    unitsSold: 0,
    unitsReturned: 0,
    inventoryReduction: 0,
    netRevenueMinor: 0,
    grossProfitMinor: 0,
    expenditureMinor: 0,
    conversionBps: 0,
    returnBps: 0,
    sellThroughBps: 0,
  });
  const treatment = empty();
  const control = empty();
  treatment.expenditureMinor = spendMinor;
  for (const skuId of [...draft.skuIds].sort()) {
    const price = snapshot.prices.find(
      (row) => row.marketId === draft.marketId && row.skuId === skuId,
    );
    const stock = snapshot.inventory.find(
      (row) => row.marketId === draft.marketId && row.skuId === skuId,
    );
    if (!price || !stock)
      throw new Error('Measurement requires verified prices and stock');
    const allocated = Math.floor((stock.onHand - stock.reserved) / 2);
    const visits = allocated * 4;
    const conversion = 300 + random.int(601);
    const uplift = random.int(651) - 150;
    const returnRate = 300 + random.int(901);

    for (const cohort of [control, treatment]) {
      const rate = cohort === treatment ? conversion + uplift : conversion;
      const sold = Math.min(allocated, Math.floor((visits * rate) / 10_000));
      const returned = Math.floor((sold * returnRate) / 10_000);
      const kept = sold - returned;
      const discount = cohort === treatment ? draft.discountBps : 0;
      const netPrice = Number(
        (BigInt(price.unitNetPriceMinor) * BigInt(10_000 - discount)) / 10_000n,
      );
      cohort.startingUnits += allocated;
      cohort.visits += visits;
      cohort.unitsSold += sold;
      cohort.unitsReturned += returned;
      cohort.inventoryReduction += kept;
      cohort.netRevenueMinor += kept * netPrice;
      cohort.grossProfitMinor += kept * (netPrice - price.unitCostMinor);
    }
  }
  for (const cohort of [treatment, control]) {
    cohort.conversionBps = basisPoints(cohort.unitsSold, cohort.visits);
    cohort.returnBps = basisPoints(cohort.unitsReturned, cohort.unitsSold);
    cohort.sellThroughBps = basisPoints(
      cohort.inventoryReduction,
      cohort.startingUnits,
    );
  }
  return campaignMeasurementSchema.parse({
    version: 1,
    resultType: 'simulated',
    currency: market.currency,
    treatment,
    control,
    estimatedIncrementalUnits:
      treatment.inventoryReduction - control.inventoryReduction,
  });
}
