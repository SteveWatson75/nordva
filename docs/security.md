# Security and authority

P01 uses synthetic readiness only. No real retailer affiliation, personal data, model credentials, publication endpoints or cloud resources. The runtime constructs only Mastra's supported offline mock, without fallback to a provider. No model/publication configuration is accepted; unsafe execution flags fail closed. No shell or network tools are exposed to the application agent. One step, zero retries. No paid adapter exists. P05 must add an explicitly approved local/free adapter; paid execution requires approved budget reservation and usage ledger first.

Mastra observability uses the PostgreSQL storage exporter with a sensitive-data filter, without remote exporters. Never submit secrets or sensitive payloads. Filtering is defence in depth, not permission to log credentials.

Campaign approval, idempotency, expiry, version binding, pre-execution revalidation and audits are acceptance criteria for P06/P08, not claims about P01. No campaign execution is implemented now. External/model outputs must be Zod-validated and commercially rechecked. Prompt injection cannot grant permissions.

## Governance boundary

Protected: `.github/`, `AGENTS.md`, this file, `scripts/guardrails/`, `src/security/`, `src/state/`, `scripts/resume.ts`, `state/project.json`, `package.json`, and safety/state tests. Initial creation is authorised. Later edits require owner approval. package.json is protected because scripts can bypass checks. project.json controls budget/authority; schema and policy code are protected too.

Local instructions and scripts are cooperative controls. They cannot enforce governance against an agent with write access to the checkout. The execution lock only prevents concurrent cooperating claims. Agent sessions must use scoped credentials with no governance-write permission. On GitHub, require owner reviews for protected paths, independently managed required CI, no bypass/force push/deletion, conversation resolution, and least-privilege tokens. Do not trust a required check implemented solely in a modifiable PR workflow. Prefer a ruleset-required workflow managed in a separate owner-controlled repository or a GitHub App check whose implementation is outside this repo. Validate enforcement with a deliberately rejected governance-only PR before claiming it works.

No remote is configured. CODEOWNERS entries are commented until a real owner identity is supplied. No GitHub protections are currently active or verified. The read-only review workflow inspects event base/head diff; it is an evidence skeleton, not an AI reviewer. It executes no PR code and cannot write reviews. AI review remains disabled pending owner-approved isolated model configuration. No pull_request_target execution.

## Local and CI checks

Lockfile install, format, ESLint, strict TypeScript, unit and PostgreSQL integration tests, migration idempotency, state graph validation, build, browser smoke, pattern-based secret scan, and vulnerability audit. Secret patterns are a bounded baseline and do not guarantee absence; external repository secret scanning should be enabled. Dependency scans fail at moderate severity; no automatic audit-fix/forced peer bypass. CI has no production secrets or paid model calls. GitHub execution is unverified until uploaded and observed.

Local PostgreSQL binds loopback. Compose requires a locally supplied password. CI password is ephemeral public test configuration. Never reuse it. P01 is not an authenticated production service. Vite binds loopback; do not expose it publicly.
