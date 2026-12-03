# Five-minute NORDVA demo

NORDVA is a fictional retailer with more stock than its current sales velocity can clear. The demo shows how a planner can turn an overstock signal into a grounded draft, approve it and inspect a simulation receipt. It runs locally on synthetic data and a deterministic Mastra mock.

## Prepare and reset

From a clean checkout, follow the Node and PostgreSQL setup in the [README](../README.md). With the loopback database running and `DATABASE_URL` exported, run these commands from the repository root.

```sh
node --import tsx scripts/synthetic-data.ts seed
node --import tsx scripts/migrate.ts
node --import tsx scripts/demo-check.ts
npm run dev
```

Open [the local dashboard](http://127.0.0.1:5173). The seed command materializes the same default fixture and checksum used by the dashboard's generator. The browser and local API regenerate that fixture in memory. The files are useful for inspecting and comparing the input.

To reset for another presentation, stop Vite, run the reset and seed commands, then restart Vite and reload the page.

```sh
node --import tsx scripts/synthetic-data.ts reset
node --import tsx scripts/synthetic-data.ts seed
npm run dev
```

Reset removes only the generated dataset and manifest. Restart clears the demo process's active drafts and resets its synthetic clock. Reload clears page-session counts. PostgreSQL retains the audit trail. The same saved receipt replays with identical measurements. A new execution has its own receipt seed, so its counts can differ across rehearsals.

## Presentation script

| Time      | Show                                                                                                                                                                                 | Say                                                                                                                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0:00–0:45 | Open Stock overview. Select **Sweden**, then **SKU01055**. Show excess units and the gap between actual and target weeks of stock.                                                   | “NORDVA has more stock than demand supports. We rank what to act on and show the inventory evidence behind the ranking.”                                                                                           |
| 0:45–1:30 | Generate a draft. Show the audience evidence when present, the email preview and commercial impact.                                                                                  | “The strategist drafts from the permitted offers and approved audiences. The commercial rules decide which offers it can propose.”                                                                                 |
| 1:30–2:10 | Show the output of `scripts/demo-check.ts`. If useful, also try **SKU00758** in the browser to show the unavailable opportunity message, then return to **SKU01055** and regenerate. | “The 50% discount is rejected against a 10% cap. A stale SKU is also blocked before it can become a campaign.”                                                                                                     |
| 2:10–3:10 | Click **Approve draft**, then **Simulate execution**. Open **Simulated campaign performance**.                                                                                       | “A reviewer approves this revision. The execution service checks the approval and latest stock again. The saved receipt makes repeated requests safe.”                                                             |
| 3:10–4:00 | Compare treatment and control, returns, gross profit and estimated incremental units.                                                                                                | “These outcomes are simulated. The incremental estimate assumes the treatment would otherwise match the control at equal exposure.”                                                                                |
| 4:00–5:00 | Show the architecture below, `state/roadmap.json`, and the repository's full CI check.                                                                                               | “Mastra coordinates the read-only drafting and the suspend/resume review. Rules and publication controls stay in application code. The roadmap tracks development, and independent review and CI gate each merge.” |

## Technical walkthrough

```mermaid
flowchart TD
    Snapshot["Synthetic inventory snapshot"] --> Rules["Ranking and commercial rules"]
    Rules --> Draft["Mastra draft workflow"]
    Draft --> Review["Human review and revision binding"]
    Review --> Execution["Revalidation and channel simulation"]
    Execution --> Receipt["PostgreSQL receipt and measurement"]
    Receipt --> Console["React dashboard"]
```

- `src/domain/inventory/ranking.ts` compares stock against market and category targets and supplies explanation codes.
- `src/mastra/agents/strategist.ts` supplies six scoped read-only tools. The mock returns structured copy and verifier-checked evidence.
- `src/mastra/workflows/campaign-draft.ts` ranks fresh items and persists a verified draft. The approval workflow suspends for a human decision.
- `src/mastra/workflows/campaign-execution.ts` checks the current approval and stock and calls the offline adapters. The PostgreSQL store commits one receipt per draft.
- `src/domain/campaign/measurement.ts` produces repeatable treatment and control outcomes from receipt identity. `scripts/evaluate-campaign.ts` runs the deterministic evaluation baseline.
- `state/roadmap.json` tracks dependencies, PRs and evidence. `npm run verify:full` runs the checks, migrations, PostgreSQL integration, Chromium journey and dependency audit used by CI. The read-only diff evidence job checks the reviewed change.

## Value, limits and handover

This workflow can reduce manual triage by showing planners where excess stock is concentrated and why it was ranked. A pilot should track time from ranking to approved campaign, net units cleared, gross profit, spend and review or execution failures. Establish a comparison group and measurement window before attributing results.

The Vite console is local and synthetic. It has no production retailer integrations or identity service. The browser supports a single simulated email channel by default. Offline adapters and tests cover additional channels and failure cases. Audience feedback uses seeded historical fixtures. Simulated measurement does not establish real lift.

The deterministic demonstration requires no paid service. A separate live-model path remains gated by explicit owner approval, an agreed model and budget, and a fail-closed reservation ledger before paid usage. No live adapter is enabled. Use the [enterprise readiness plan](enterprise-readiness.md) to scope a read-only pilot and identify owners.
