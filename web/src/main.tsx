import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  rankCampaignCandidates,
  type RankedCandidate,
} from '../../src/domain/inventory/ranking.js';
import { generateSyntheticDataset } from '../../src/domain/synthetic/generator.js';
import type { ExecutionReceipt } from '../../src/domain/campaign/execution.js';
import { CampaignReview, SimulationHistory } from './CampaignReview.js';
import './style.css';

const data = generateSyntheticDataset();
const ranking = rankCampaignCandidates(data);
const products = new Map(data.products.map((product) => [product.id, product]));
const skus = new Map(data.skus.map((sku) => [sku.id, sku]));
const markets = { SE: 'Sweden', DE: 'Germany', GB: 'United Kingdom' };
const categories = {
  basics: 'Basics',
  knitwear: 'Knitwear',
  outerwear: 'Outerwear',
};
const severityOrder = { high: 3, medium: 2, low: 1 };
const count = new Intl.NumberFormat('en-GB');
const decimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const keyOf = (item: RankedCandidate) => `${item.marketId}:${item.skuId}`;

function BarChart({
  label,
  rows,
}: {
  label: string;
  rows: { label: string; value: number }[];
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <figure>
      <figcaption>{label}</figcaption>
      <ul className="bars">
        {rows.map((row) => (
          <li key={row.label}>
            <span>{row.label}</span>
            <meter min={0} max={max} value={row.value} aria-label={row.label} />
            <strong>{decimal.format(row.value)}</strong>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function OpportunityDetail({ candidate }: { candidate: RankedCandidate }) {
  const product = products.get(candidate.productId);
  const sku = skus.get(candidate.skuId);
  const metrics = candidate.metrics;
  const sales = data.weeklySales
    .filter(
      (row) =>
        row.skuId === candidate.skuId && row.marketId === candidate.marketId,
    )
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    .slice(-6);
  return (
    <section className="panel detail" aria-labelledby="selected-heading">
      <p className="eyebrow">Selected opportunity</p>
      <h2 id="selected-heading">{product?.name ?? candidate.productId}</h2>
      <p className="muted">
        {markets[candidate.marketId]} · {sku?.colour} · Size {sku?.size}
      </p>
      <p className="sku">{candidate.skuId}</p>
      <dl className="detail-stats">
        <div>
          <dt>Available</dt>
          <dd>{count.format(metrics.availableStockUnits)}</dd>
        </div>
        <div>
          <dt>Excess</dt>
          <dd>{count.format(candidate.excessInventoryUnits)}</dd>
        </div>
        <div>
          <dt>Units / week</dt>
          <dd>
            {metrics.salesVelocityUnitsPerWeek === null
              ? '—'
              : decimal.format(metrics.salesVelocityUnitsPerWeek)}
          </dd>
        </div>
      </dl>
      <h3>Why it ranks</h3>
      <ul className="evidence">
        {candidate.evidence.map((item) => (
          <li key={item.code}>
            {item.code === 'inventory_value_at_risk' && item.metric !== null
              ? `${new Intl.NumberFormat('en-GB', { style: 'currency', currency: data.markets.find((market) => market.id === candidate.marketId)?.currency ?? 'SEK' }).format(item.metric / 100)} of excess stock at cost`
              : item.detail}
          </li>
        ))}
      </ul>
      <BarChart
        label="Weeks of stock"
        rows={[
          ...(metrics.weeksOfStock === null
            ? []
            : [{ label: 'Actual', value: metrics.weeksOfStock }]),
          { label: 'Target', value: metrics.targetWeeks },
        ]}
      />
      {metrics.weeksOfStock === null && (
        <p className="muted">
          Actual weeks unavailable with current sales data.
        </p>
      )}
      {sales.length > 0 && (
        <BarChart
          label="Weekly units sold"
          rows={sales.map((row) => ({
            label: row.weekStart.slice(5),
            value: row.unitsSold,
          }))}
        />
      )}
    </section>
  );
}

function App() {
  const [market, setMarket] = useState('');
  const [category, setCategory] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [limit, setLimit] = useState(10);
  const [receipts, setReceipts] = useState<ExecutionReceipt[]>([]);
  const [verifiedDrafts, setVerifiedDrafts] = useState(() => new Set<string>());
  function recordVerifiedDraft(id: string) {
    setVerifiedDrafts((previous) => new Set([...previous, id]));
  }
  function recordSimulation(receipt: ExecutionReceipt) {
    setReceipts((history) => [
      receipt,
      ...history.filter((row) => row.draftId !== receipt.draftId),
    ]);
  }
  const matches = (item: { marketId: string; metrics: { category: string } }) =>
    (!market || item.marketId === market) &&
    (!category || item.metrics.category === category);
  const candidates = ranking.candidates.filter(matches);
  if (!market)
    candidates.sort(
      (a, b) =>
        severityOrder[b.overstockSeverity] -
          severityOrder[a.overstockSeverity] ||
        b.excessInventoryUnits - a.excessInventoryUnits ||
        keyOf(a).localeCompare(keyOf(b)),
    );
  const excluded = ranking.excluded.filter(matches);
  const selected =
    candidates.find((item) => keyOf(item) === selectedKey) ?? candidates[0];
  const available = [...candidates, ...excluded].reduce(
    (sum, item) => sum + item.metrics.availableStockUnits,
    0,
  );
  const excess = candidates.reduce(
    (sum, item) => sum + item.excessInventoryUnits,
    0,
  );
  const groups = new Map<string, number>();
  for (const item of candidates) {
    const label = `${markets[item.marketId]} · ${categories[item.category]}`;
    groups.set(label, (groups.get(label) ?? 0) + item.excessInventoryUnits);
  }
  const resetSelection = () => {
    setSelectedKey('');
    setLimit(10);
  };

  return (
    <>
      <a className="skip-link" href="#dashboard-main">
        Skip to dashboard
      </a>
      <header className="masthead">
        <div className="brand">
          NORDVA <span>Retail operations</span>
        </div>
        <div className="snapshot">
          Synthetic snapshot{' '}
          <time dateTime={data.asOf}>{data.asOf.slice(0, 10)}</time>
        </div>
      </header>
      <main id="dashboard-main" tabIndex={-1}>
        <div className="title-row">
          <div>
            <p className="eyebrow">Inventory</p>
            <h1>Stock overview</h1>
          </div>
          <div className="filters">
            <label>
              Market{' '}
              <select
                aria-label="Market"
                value={market}
                onChange={(event) => {
                  setMarket(event.target.value);
                  resetSelection();
                }}
              >
                <option value="">All markets</option>
                {Object.entries(markets).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Category{' '}
              <select
                aria-label="Category"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value);
                  resetSelection();
                }}
              >
                <option value="">All categories</option>
                {Object.entries(categories).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <dl className="kpis">
          <div>
            <dt>Available units</dt>
            <dd>{count.format(available)}</dd>
          </div>
          <div>
            <dt>Excess units</dt>
            <dd>{count.format(excess)}</dd>
          </div>
          <div>
            <dt>Ranked SKU–market pairs</dt>
            <dd>{count.format(candidates.length)}</dd>
          </div>
        </dl>
        <div className="workspace">
          <div className="inventory">
            <section className="panel" aria-labelledby="opportunities-heading">
              <h2 id="opportunities-heading">Ranked opportunities</h2>
              {candidates.length === 0 ? (
                <p>No overstock matches these filters.</p>
              ) : (
                <>
                  <div
                    className="table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Ranked opportunity table"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Product / SKU</th>
                          <th scope="col">Market</th>
                          <th scope="col">Severity</th>
                          <th scope="col">Excess units</th>
                        </tr>
                      </thead>
                      <tbody>
                        {candidates.slice(0, limit).map((item) => (
                          <tr
                            key={keyOf(item)}
                            className={
                              selected === item ? 'selected-row' : undefined
                            }
                          >
                            <th scope="row">
                              <button
                                className="product-button"
                                aria-pressed={selected === item}
                                onClick={() => setSelectedKey(keyOf(item))}
                              >
                                {products.get(item.productId)?.name ??
                                  item.productId}
                                <small>{item.skuId}</small>
                              </button>
                            </th>
                            <td>{markets[item.marketId]}</td>
                            <td>
                              <span
                                className={`severity ${item.overstockSeverity}`}
                              >
                                {item.overstockSeverity}
                              </span>
                            </td>
                            <td>{count.format(item.excessInventoryUnits)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {limit < candidates.length && (
                    <button
                      className="more"
                      onClick={() => setLimit(limit + 10)}
                    >
                      Show more opportunities
                    </button>
                  )}
                </>
              )}
            </section>
            <section className="panel">
              <h2>Overstock breakdown</h2>
              {groups.size ? (
                <BarChart
                  label="Excess units by market and category"
                  rows={[...groups]
                    .sort((a, b) => b[1] - a[1])
                    .map(([label, value]) => ({ label, value }))}
                />
              ) : (
                <p>No excess stock in this selection.</p>
              )}
            </section>
          </div>
          <div className="inventory">
            {selected && (
              <>
                <OpportunityDetail candidate={selected} />
                <CampaignReview
                  key={keyOf(selected)}
                  candidate={selected}
                  onSimulation={recordSimulation}
                  onDraftVerified={recordVerifiedDraft}
                />
              </>
            )}
            <SimulationHistory
              receipts={receipts}
              verifiedDrafts={verifiedDrafts.size}
            />
          </div>
        </div>
        <footer aria-label="Execution safeguards">
          Paid execution disabled · External campaign writes disabled · No
          affiliation with any real retailer.
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
