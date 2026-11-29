# Owner decisions

D01 — Resolved 2026-11-29. Owner explicitly approved the P01 foundation. Recording foundationApproved=true and continuing the approved roadmap is authorised. No paid execution, external campaign writes, automatic merges or permission expansion is authorised.

D02 — Resolved 2026-11-29. Owner selected https://github.com/SteveWatson75/nordva.git. Inspection confirms an empty public repository, main default branch, and push access. Approved foundation may initialise main; subsequent feature work uses scoped pull requests.

D03 — GitHub governance enforcement (open, does not block local feature work).
Context: repository rulesets list is empty; CODEOWNERS still has commented placeholders. Options: owner configures required CI, review and trusted governance controls, or explicitly authorises a scoped setup change. Recommendation: require passing checks, owner review, resolved conversations and prevent force-push/deletion/bypass. Risk of delay: cooperative local guardrails cannot protect against someone rewriting the checkout or bypassing review. No branch-protection settings or permission grants have been changed.

D04 — Protected-path routine updates (open, does not block local feature work).
Context: state/project.json and package.json are protected after foundation approval. Routine task progress is recorded in roadmap.json/progress.md, so project.json's lastCompletedTask/lastVerifiedCommit lag the verified main baseline (currently main merge 10ff0b1a73611658a1ba8ab4e6702729a4c11825). P02-02 seed/reset commands run as `npx tsx scripts/synthetic-data.ts seed|reset` because adding npm script aliases would change package.json. Options: owner authorises these scoped convenience updates (progress-field refresh plus data:seed/data:reset script aliases), or keeps both files frozen. Recommendation: authorise narrowly scoped updates of exactly these fields/scripts. Risk of delay: minor ergonomics only; state stays valid and work is unblocked.
