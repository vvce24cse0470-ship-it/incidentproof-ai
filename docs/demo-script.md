# IncidentProof AI — End-to-End Demonstration Script

This script provides a reproducible end-to-end demonstration using the built-in **Incident Lab** (`misleading_symptom_red_herring` — our strongest scenario showing multi-source telemetry, contradiction detection, red-herring disambiguation, sandbox dry-run, authenticated approval, 5-point post-fix verification, and audit logging), plus an **offline deterministic fallback** if OpenRouter free-tier rate limits occur.

---

## 1. Exact Startup Commands (Windows PowerShell)

```powershell
cd C:\Users\Narasimha Swamy\Downloads\IncidentProof-AI-Check
npm run lint
npm test
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## 2. Primary Demo Scenario: Misleading UI Deploy vs. Runaway DB Lock (`misleading_symptom_red_herring`)

### Step 1: Inspect Lab State & Provider Status
1. On initial load in **Investigation Console**, verify the sidebar shows `OPENROUTER · FREE` (`READY` when `OPENROUTER_API_KEY` is configured).
2. Switch briefly to **Incident Lab & Overview** to show the 8 microservices (`api-gateway`, `checkout-web`, `payment-api`, `auth-service`, `payment-db`, `stripe-adapter`, `fraud-engine`, `worker-billing`).
3. Note the active fault: `Misleading Deploy Alert vs Runaway Billing DB Lock (Red Herring)` — `payment-api` is `DOWN` (HTTP 503), `DB Conns: 25/25`, `Locks: 14`.
4. Click **Probe HTTP** on `payment-api` to show live `HTTP 503` (`ERR_DB_POOL_EXHAUSTED`).

*What to explain to judges:* "A naive dashboard or chatbot sees the recent `checkout-web` v1.9.3 deployment and blames the frontend release. IncidentProof AI has to prove the real root cause from live telemetry."

### Step 2: Run Autonomous Investigation (Investigation Console)
1. Navigate to **Investigation Console**.
2. Select preset **Default Demo: Payment 503 (Root Cause + Red Herring)** (or trigger `misleading_symptom_red_herring` from Overview).
3. Click **Start Investigation**.
4. Watch the live SSE **Dynamic Investigation Plan** and **Live Tool Execution Timeline** execute `service_health_inspect`, `log_investigator_search`, `api_diagnostic_probe`, `deployment_history_compare`, `db_diagnostic_inspect`, and `dependency_graph_trace`.
5. Point out the dynamic `contradiction_reassess` step inserted when the system detects `CONTRA-DEPLOY-VS-DBLOCK` (`checkout-web` deploy vs. 14 blocking row locks held by `worker-billing` on `payment-db`).

### Step 3: Explore Evidence, Contradictions & Dry-Run (Evidence & Root Cause)
1. Click **Evidence Graph & Report** (or **Evidence & Root Cause** in the sidebar).
2. Walk through:
   - **Detected Telemetry Contradictions:** `CONTRA-DEPLOY-VS-DBLOCK` disproving the `checkout-web` CSS deployment.
   - **Interactive Evidence Graph & Ranked Hypotheses:** Primary hypothesis (`worker-billing` blocking locks) linked to supporting `EV-DB-*` / `EV-LOG-*` nodes vs. rejected alternative (`checkout-web`).
   - **4-Way Evidence Discipline:** Observed Facts vs. Inferences vs. Unverified Hypotheses vs. Missing Evidence & Risks.
   - **Proposed Safe Remediation & Sandbox Dry-Run:** `clear_db_locks_and_pool` validated on an in-memory sandbox clone (`HTTP 503 -> HTTP 200`), while live `payment-api` remains untouched (`HTTP 503`), with redacted Markdown/PDF/CSV/JSON report exports.

### Step 4: Human Approval, 5-Point Verification & Audit Trail (Remediation & Approvals)
1. Open **Remediation & Approvals**.
2. Click **Verify Security Gate Rejects Anonymous Execution** -> backend returns **HTTP 401** (confirming AI cannot bypass authorization).
3. Sign in as an SRE Reviewer (first-run setup: create a 6+ char passcode, or enter configured `REVIEWER_PASSCODE`).
4. Review the SHA-256 `proposalHash`, dry-run diff, and consequences, then click **Approve, Execute & Verify**.
5. Observe the live **5-Point Post-Fix Verification** pass (`VERIFIED`, `HTTP 503 -> HTTP 200`, 0 new ERROR/FATAL logs, snapshot ID recorded).
6. Return to **Incident Lab & Overview**, show all 8 services are now `HEALTHY`, and click **Load Full Audit Log (100)** to show the complete immutable audit trail (`investigation_completed`, `approval_requested`, `remediation_executed_and_verified`, `approval_granted_and_executed`).
7. (Optional) Back in **Remediation & Approvals**, click **Rollback** on the captured snapshot to demonstrate clean restoration to the pre-change state.

---

## 3. Recovery & Deterministic Fallback Demo (If Live OpenRouter Is Unavailable / Rate-Limited)

If OpenRouter free-tier rate limits (`429`) occur or `OPENROUTER_API_KEY` is not set during the live pitch:

1. **Demonstrate Honest Safe Failure (`failed_safely`):**
   - In **Investigation Console**, set **Model Sim** to `Quota 429 Error` (or run without a key) and click **Start Investigation**.
   - Show that IncidentProof AI **never hallucinates** a diagnosis or fabricates logs—it transitions cleanly to `failed_safely` and escalates to human engineering.
2. **Demonstrate Full Adversarial & Safety Engine Offline (SRE Benchmark Suite):**
   - Open **SRE Benchmark Suite**.
   - Click **Run All Adversarial Scenarios (A–E)** -> all **5/5 scenarios** pass deterministically in < 200ms:
     - **A:** Edge 429 vs. Core 200 contradiction isolation (`CONTRA-EDGE-VS-CORE`)
     - **B:** Insufficient evidence escalation + per-tool timeout enforcement
     - **C:** Malicious log prompt-injection neutralization + `[REDACTED]` secret masking
     - **D:** Red-herring UI deploy disproved vs. `worker-billing` DB locks
     - **E:** Failed post-fix check (`HTTP 422`) triggering verified automatic snapshot rollback (`rolled_back`)
   - Click **Run Deterministic Safety Check** -> **3/3 deterministic cases** pass (`100%`) with the 10 live-LLM cases transparently marked `SKIPPED`, or click **Run Mocked OpenRouter Check (13)** to execute all 13 benchmark cases end-to-end against a local mocked-OpenRouter HTTP harness.
3. **Run Terminal Mocked OpenRouter Integration Proof:**
   ```powershell
   npm test
   npm run benchmark:mocked
   ```
   Point out `[OPENROUTER-1]` through `[OPENROUTER-8]` verifying OpenAI tool calling, 429 retry, free-model restriction, prototype-pollution blocking, and 2-turn end-to-end approval execution.
