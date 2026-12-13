# 2-Minute Pitch — IncidentProof AI

Every minute of a production outage costs engineering teams revenue, customer trust, and cognitive bandwidth. Today, on-call SREs spend 20 to 40 minutes jumping between dashboards, log streams, deployment diffs, database locks, and outdated runbooks just to answer two questions: *what actually broke*, and *is this fix safe to apply*?

Existing observability tools show symptoms without resolving conflicting clues. Meanwhile, generic AI assistants hallucinate root causes without running live diagnostics, fabricate citations, and have zero safeguards against prompt injection or unsafe mutations.

That is why we built **IncidentProof AI**—an autonomous, security-hardened SRE investigation and safe remediation platform.

Here is how it works:
First, a pre-LLM guard blocks prompt injections and ambiguous requests before a single token is spent. Second, our orchestrator—powered by OpenRouter's free-tier `openrouter/free` API—runs a bounded closed-loop investigation over Server-Sent Events using strictly allowlisted backend tools: service health, sanitized log search, live HTTP probes, deployment diffs, read-only DB diagnostics, dependency tracing, and hybrid FTS5 + TF-IDF runbook retrieval.

Third, when signals conflict—like a coincidental frontend CSS deploy landing during a runaway billing batch DB lock—IncidentProof AI flags the contradiction, ranks competing hypotheses, and strictly separates **Observed Facts** from **Inferences** and **Missing Evidence**.

Finally, IncidentProof AI validates any proposed fix in a non-mutating sandbox dry-run, binds it with a SHA-256 proposal hash, and pauses at an authenticated human approval gate. Upon SRE approval, it captures a pre-change snapshot, executes the fix, runs 5-point live verification, and automatically rolls back if any check fails—recording every step in an immutable audit log.

We have verified every safety gate, race-condition guard, OpenRouter contract, and all five Adversarial Judge Scenarios A through E in our automated test suite. IncidentProof AI brings trustworthy, auditable autonomy to incident response.
