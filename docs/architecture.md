# Architecture

NORDVA is a fictional Scandinavian retailer. This independent synthetic proof of concept has no authorisation or affiliation with H&M or another real retailer.

```mermaid
flowchart LR
  Browser[React / Vite dashboard] --> API[Future authenticated application API]
  API --> Domain[Deterministic inventory and commercial services]
  Domain --> Workflow[Mastra workflow / single strategist]
  Workflow --> Approval[Human approval and revalidation]
  Approval --> Simulator[Simulated marketing adapters only]
  Workflow --> PG[(PostgreSQL)]
  Domain --> PG
```

Only foundation pieces exist at P01: React readiness screen, a real Mastra workflow and one mock-backed readiness agent, Zod state schemas, Drizzle event persistence, PostgreSQL Mastra storage and supported observability exporter. The diagram describes target flow; domain logic, authenticated API, strategist and approval/execution are roadmap work. The readiness agent will be replaced by the single strategist, not retained as an extra agent. Framework features implement workflows/storage/traces, rather than custom equivalents.

Business rules stay outside Mastra. External providers and adapters are injected at service boundaries. P01 database clients and application factory receive connection strings; P05 adds a bounded model interface. Persistence is PostgreSQL with application tables migrated by Drizzle and framework tables in a separate `mastra` schema. No monorepo manager, queue or cloud service.

Development execution is a deterministic state selector and documented agent procedure, completely separate from the application agent. One local lock; atomic roadmap writes; no distributed coordination or general-purpose orchestration engine. Human oversight is a prerequisite for campaign execution and governance edits.

See decisions/0001-foundation.md for trade-offs and installed-version evidence in verification.md.

The campaign strategist is constructed per request with six read-only tools. The caller supplies a validated synthetic snapshot, campaign scope, approved segment IDs and commercial inputs. Tools accept no model-supplied scope, return at most 25 rows per collection, and share a 12-call budget. Each asynchronous read receives cancellation and a one-second deadline. Providers must cooperate with cancellation to stop their underlying work. The initial strategist uses an offline Mastra mock.

The offline draft entry point selects the first permitted strategy and approved segment in stable source order, renders conservative mock copy, and runs Mastra structured output against the Zod campaign draft contract. Missing strategies or audiences fail before inference.

The campaign draft gate rechecks the proposal against current scoped commercial options, approved aggregate audiences, product associations and exact stock evidence. The offline prototype admits only approved campaign copy and approved assumptions and risks. It returns stable rejection codes for unverified output. Arbitrary copy requires a separate claim-verification design before it can enter this path.

The campaign draft workflow uses a caller-supplied snapshot reader, clock and commercial policy. It ranks fresh overstock SKUs within one market and considers product groups in rank order, up to 25 SKUs per group. It saves the first grounded draft to PostgreSQL by Mastra run ID. Replaying a save with identical content is idempotent and changed content under the same ID is rejected.

Campaign review suspends on the draft ID, revision and canonical content digest. Resume calls a trusted reviewer authentication boundary. The caller must verify the live reviewer and their access to the draft independently of serialized workflow state and action payloads. PostgreSQL advances the revision atomically. Approval lasts 15 minutes. A valid edit replaces the draft and clears its decision. Rejected drafts require an edit before approval, and expired drafts require a new review.

The execution service accepts an approval token signed by a trusted server-side caller. Tokens bind the draft ID, revision, digest and approval deadline. The service keeps them outside Mastra snapshots. It serializes decisions and simulated execution on the draft row and revalidates the current synthetic context before recording a receipt. A failed operation rolls back. Retry with the same current approval returns the stored receipt, while an expired token is rejected. Approval changes and execution receipts are durable audit records. Execution records channels only and performs no delivery.

A receipt recorded before the campaign start represents simulated scheduling. The execution boundary rejects a campaign once its end time is reached.

The inventory dashboard generates the deterministic NORDVA dataset in the browser and reuses the inventory ranking module. Its market and category filters apply to both available units and ranked overstock. Stock values are reported in units across markets to avoid mixing currencies. The selected SKU panel shows the ranking evidence, weeks against target and recent weekly unit sales.

The all-market view orders by severity and excess units. A market-specific view keeps the domain ranking in that market's currency.

The dashboard's campaign console runs in Vite development mode with a loopback-only browser endpoint and local PostgreSQL. It limits review to drafts generated in the same process, uses the synthetic snapshot clock and keeps approval tokens server-side. The database preserves drafts, review events and execution receipts. The dashboard lists completed simulations for the current page session.

Dashboard verification counts each successfully validated draft once and each returned simulated execution receipt once, for the current page session. These are operational outcomes of the offline gate. The regression and evaluation datasets are run separately by CI.

The execution receipt contains the outcome of each email, push, merchandising or paid social mock and all attempts under its stable draft-revision-channel key. Temporary outcomes get up to three total attempts, permanent outcomes stop the channel, and the next channel still runs. Adapters are deterministic and side-effect free. The existing PostgreSQL transaction saves the entire receipt once, so duplicate requests return the committed result without retrying any channel. An interruption before commit can safely replay the pure simulation. Old success receipts remain readable.

Campaign measurement v1 stores synthetic treatment and control outcomes in the execution receipt. A SHA-256 seed based on draft ID, approval revision and content digest drives reproducible conversion, uplift and return draws. Each SKU splits available stock into equal cohorts, leaves odd units unallocated and models four visits per allocated unit. One conversion represents one gross unit. Net stock reduction subtracts returns. Revenue and gross profit use retained units, net-of-tax prices and approved unit costs. The treatment applies the draft discount and reports the verified strategy expenditure separately from gross profit. Control uses the base price and no campaign expenditure.

Estimated incremental net units subtract the simulated control's retained units from the treatment's retained units, assuming equal exposure and that the treatment would otherwise match the control. This is a modeled counterfactual, with no causal evidence about real sales. A partial channel run is modeled in aggregate if at least one channel succeeded. All-channel failures have no performance estimate. Drafts can prefer an approved audience based on SKU-and-market-matched synthetic historical campaign conversion rates. The supporting campaign reference is validated before execution. Newly simulated measurements remain in execution history and do not rewrite the historical fixture.
