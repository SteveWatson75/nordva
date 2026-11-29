# Owner decisions

D01 — Resolved 2026-11-29. Owner explicitly approved the P01 foundation. Recording foundationApproved=true and continuing the approved roadmap is authorised. No paid execution, external campaign writes, automatic merges or permission expansion is authorised.

D02 — Resolved 2026-11-29. Owner selected https://github.com/SteveWatson75/nordva.git. Inspection confirms an empty public repository, main default branch, and push access. Approved foundation may initialise main; subsequent feature work uses scoped pull requests.

D03 — GitHub governance enforcement (open, does not block local feature work).
Context: repository rulesets list is empty; CODEOWNERS still has commented placeholders. Options: owner configures required CI, review and trusted governance controls, or explicitly authorises a scoped setup change. Recommendation: require passing checks, owner review, resolved conversations and prevent force-push/deletion/bypass. Risk of delay: cooperative local guardrails cannot protect against someone rewriting the checkout or bypassing review. No branch-protection settings or permission grants have been changed.
