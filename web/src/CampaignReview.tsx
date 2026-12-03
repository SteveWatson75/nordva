import { useState } from 'react';
import type { CampaignConsoleResponse } from '../../src/demo/campaign-console.js';
import type { ExecutionReceipt } from '../../src/domain/campaign/execution.js';
import type { RankedCandidate } from '../../src/domain/inventory/ranking.js';

type Action = 'generate' | 'approve' | 'reject' | 'simulate';

export function CampaignReview({
  candidate,
  onSimulation,
  onDraftVerified,
}: {
  candidate: RankedCandidate;
  onSimulation: (receipt: ExecutionReceipt) => void;
  onDraftVerified: (id: string) => void;
}) {
  const [result, setResult] = useState<CampaignConsoleResponse | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const record = result?.record;
  const draft = record?.draft;

  async function send(action: Action) {
    if (action !== 'generate' && !record) return;
    setWorking(true);
    setError('');
    try {
      const response = await fetch('/api/demo/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'generate'
            ? { action, marketId: candidate.marketId, skuId: candidate.skuId }
            : { action, id: record?.id, revision: record?.revision },
        ),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message =
          payload &&
          typeof payload === 'object' &&
          'error' in payload &&
          typeof payload.error === 'string'
            ? payload.error
            : 'The local campaign console could not complete the request.';
        setError(message);
        return;
      }
      const updated = payload as CampaignConsoleResponse;
      setResult(updated);
      if (action === 'generate') onDraftVerified(updated.record.id);
      if (updated.receipt) onSimulation(updated.receipt);
    } catch {
      setError(
        'Campaign controls are unavailable. Run the local Vite server with PostgreSQL configured.',
      );
    } finally {
      setWorking(false);
    }
  }

  const money = (minor: number) =>
    new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: result?.impact.currency ?? 'SEK',
    }).format(minor / 100);

  return (
    <section className="panel" aria-labelledby="campaign-review-heading">
      <h2 id="campaign-review-heading">Campaign review</h2>
      <p className="muted">Synthetic draft for {candidate.skuId}</p>
      {error && (
        <p className="campaign-error" role="alert">
          {error}
        </p>
      )}
      <div className="campaign-actions">
        <button
          className="primary"
          type="button"
          disabled={working}
          onClick={() => void send('generate')}
        >
          {draft ? 'Generate new draft' : 'Generate draft'}
        </button>
        {working && <span role="status">Working…</span>}
      </div>
      {draft && result && (
        <>
          <div className="campaign-preview">
            <h3>{draft.name}</h3>
            <p className="muted">
              {draft.strategy.replaceAll('_', ' ')} · {draft.discountBps / 100}%
              discount · {draft.channels.join(', ')}
            </p>
            <dl>
              <dt>Email subject</dt>
              <dd>{draft.emailSubject}</dd>
              <dt>Email body</dt>
              <dd>{draft.emailBody}</dd>
              {draft.assumptions.length > 1 && (
                <>
                  <dt>Historical audience evidence</dt>
                  {draft.assumptions.slice(1).map((assumption) => (
                    <dd key={assumption}>{assumption}</dd>
                  ))}
                </>
              )}
              <dt>Creative brief</dt>
              <dd>{draft.creativeBrief}</dd>
            </dl>
          </div>
          <h3>Commercial impact</h3>
          <p>Net unit price {money(result.impact.unitNetPriceMinor)}</p>
          <p>
            Illustrative gross profit {money(result.impact.grossProfitMinor)} if
            all {result.impact.excessUnits} excess units sell.
          </p>
          <div className="campaign-actions">
            {result.receipt ? (
              <span role="status">
                {result.receipt.status === 'simulated'
                  ? 'Simulation recorded'
                  : result.receipt.status === 'partially_simulated'
                    ? 'Partial simulation recorded'
                    : 'Simulation failed on all channels'}
              </span>
            ) : record?.decision?.status === 'rejected' ? (
              <span role="status">Draft rejected</span>
            ) : record?.decision?.status === 'approved' ? (
              <>
                <span role="status">Draft approved</span>
                <button
                  className="primary"
                  type="button"
                  disabled={working}
                  onClick={() => void send('simulate')}
                >
                  Simulate execution
                </button>
              </>
            ) : (
              <>
                <span role="status">
                  Draft verified. Awaiting human review.
                </span>
                <button
                  className="primary"
                  type="button"
                  disabled={working}
                  onClick={() => void send('approve')}
                >
                  Approve draft
                </button>
                <button
                  className="more secondary"
                  type="button"
                  disabled={working}
                  onClick={() => void send('reject')}
                >
                  Reject draft
                </button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function CampaignPerformance({
  measurement,
}: {
  measurement: NonNullable<ExecutionReceipt['measurement']>;
}) {
  const money = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: measurement.currency,
  });
  const rows = [
    ['Units sold', 'unitsSold'],
    ['Stock reduction', 'inventoryReduction'],
    ['Sell-through', 'sellThroughBps'],
    ['Net revenue', 'netRevenueMinor'],
    ['Gross profit', 'grossProfitMinor'],
    ['Campaign expenditure', 'expenditureMinor'],
    ['Conversion rate', 'conversionBps'],
    ['Return rate', 'returnBps'],
  ] as const;
  const format = (key: (typeof rows)[number][1], value: number) =>
    key.endsWith('Minor')
      ? money.format(value / 100)
      : key.endsWith('Bps')
        ? `${value / 100}%`
        : String(value);
  return (
    <details className="campaign-performance">
      <summary>Simulated campaign performance</summary>
      <p className="muted">Synthetic treatment and control outcomes.</p>
      <div className="table-scroll">
        <table aria-label="Simulated campaign results">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              <th scope="col">Treatment</th>
              <th scope="col">Control</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, key]) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{format(key, measurement.treatment[key])}</td>
                <td>{format(key, measurement.control[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Estimated incremental net units{' '}
        <strong>{measurement.estimatedIncrementalUnits}</strong>
      </p>
      <p className="muted">
        Estimate assumes treatment would otherwise match the simulated control
        at equal exposure.
      </p>
    </details>
  );
}

export function SimulationHistory({
  receipts,
  verifiedDrafts,
}: {
  receipts: ExecutionReceipt[];
  verifiedDrafts: number;
}) {
  return (
    <section className="panel" aria-labelledby="simulation-history-heading">
      <h2 id="simulation-history-heading">Simulated execution history</h2>
      <dl className="session-summary" aria-label="Session verification summary">
        <div>
          <dt>Drafts verified</dt>
          <dd>{verifiedDrafts}</dd>
        </div>
        <div>
          <dt>Executions simulated</dt>
          <dd>{receipts.length}</dd>
        </div>
      </dl>
      <p className="muted">
        Verified drafts passed schema, inventory evidence and commercial checks.
      </p>
      {receipts.length ? (
        <ul className="history-list">
          {receipts.map((receipt) => (
            <li key={receipt.draftId}>
              <strong>{receipt.channels.join(', ')} simulation</strong>
              {receipt.channelResults?.some(
                (result) => result.attempts.at(-1) !== 'simulated',
              ) && (
                <ul>
                  {receipt.channelResults.map((result) => (
                    <li key={result.channel}>
                      {result.channel.replaceAll('_', ' ')} ·{' '}
                      {result.attempts.at(-1)?.replaceAll('_', ' ')} ·{' '}
                      {result.attempts.length} attempts
                    </li>
                  ))}
                </ul>
              )}
              <time dateTime={receipt.recordedAt}>
                {receipt.recordedAt.slice(0, 16).replace('T', ' ')} UTC
              </time>
              {receipt.measurement && (
                <CampaignPerformance measurement={receipt.measurement} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No simulations in this session.</p>
      )}
    </section>
  );
}
