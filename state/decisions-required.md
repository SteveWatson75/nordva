# Owner decisions

D01 — Foundation approval (pending after P01 verification).
Context: the brief requires stopping after P01. Options: approve the reviewed foundation and authorise the next bounded run, or request changes. Recommendation: review verification evidence and remaining local/remote limitations first. Approval authorises recording foundationApproved=true and clearing this gate; it does not authorise paid models, real campaigns or merges. Until then P02 cannot be selected.

D02 — GitHub destination (optional; no remote configured).
Options: provide an existing repository destination, or keep local. Recommendation: use an owner-controlled private repository with required CI and CODEOWNERS rules before ongoing development. No remote writes are performed in this bootstrap. Without a destination, PRs, external reviews and branch protection cannot be verified or enforced.
