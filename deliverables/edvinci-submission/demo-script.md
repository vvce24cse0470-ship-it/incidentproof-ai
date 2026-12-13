# Demonstration Script (3-Minute Live Demo & Fallback)

See [../../docs/demo-script.md](../../docs/demo-script.md) for the complete operational runbook.

## 3-Minute Demo Narration

- **0:00–0:35 — The Problem & Incident Lab Setup:**
  Show **Incident Lab & Overview**. Point out the 8 microservices, `payment-api` down (`HTTP 503`), `DB Conns: 25/25`, `Locks: 14`, and the coincidental `checkout-web` v1.9.3 deployment. Probe `payment-api` live (`HTTP 503`). Explain why naive dashboards or chatbots blame the recent UI deploy.
- **0:35–1:20 — Autonomous Investigation over SSE:**
  Switch to **Investigation Console** (note `OPENROUTER · FREE` active badge). Launch **Default Demo: Payment 503 (Root Cause + Red Herring)**. Narrate the live SSE plan and tool calls (`service_health_inspect`, `log_investigator_search`, `api_diagnostic_probe`, `deployment_history_compare`, `db_diagnostic_inspect`), highlighting the dynamic `contradiction_reassess` step.
- **1:20–2:05 — Evidence Graph, Contradictions & Dry-Run:**
  Open **Evidence & Root Cause**. Show `CONTRA-DEPLOY-VS-DBLOCK`, the interactive **Evidence Graph** linking `EV-DB-*` and `EV-LOG-*` to the primary hypothesis (`worker-billing` blocking locks) while rejecting `checkout-web`, the **4-Way Evidence Discipline**, and the **Sandbox Dry-Run** (`HTTP 503 -> HTTP 200`) proving live infrastructure has not been touched yet.
- **2:05–2:50 — Authenticated Gate, 5-Point Verification & Audit Trail:**
  Open **Remediation & Approvals**. Click **Verify Security Gate Rejects Anonymous Execution** (`HTTP 401`). Sign in as SRE Reviewer, inspect the SHA-256 `proposalHash`, and click **Approve, Execute & Verify**. Show all 5 post-fix checks passing (`VERIFIED`, `HTTP 503 -> HTTP 200`), then highlight the immutable **Audit Log** and one-click snapshot **Rollback**.
- **2:50–3:00 — Adversarial Validation & Wrap-Up:**
  Point to **SRE Benchmark Suite** (`5/5` Adversarial Judge Scenarios A–E) and close.

## Fallback If OpenRouter Free Tier Is Rate-Limited

Run **Adversarial Judge Mode (Scenarios A–E)**, **Run Deterministic Safety Check**, and **Run Mocked OpenRouter Check (13)** directly in **SRE Benchmark Suite**, plus trigger **Model Sim: Quota 429 Error** in **Investigation Console** to prove `failed_safely` escalation without hallucination.
