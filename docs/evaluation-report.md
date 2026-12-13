# IncidentProof AI — Evaluation Report

This report records actual verified evaluation runs from the repository's CLI runners (`server/tests/run_benchmark.ts`) and test suite (`server/tests/run_tests.ts`). Skipped live-LLM cases are never counted as passed.

## 1. Test Environment & Methodology

- **AI Provider Configuration:** `AI_PROVIDER=openrouter`, `OPENROUTER_MODEL=openrouter/free`, server-side API key (`OPENROUTER_API_KEY` intentionally unset in offline repository environment).
- **Lab Environment:** Controlled synthetic SQLite (`node:sqlite`) + Express 4 Incident Lab (8 microservices, 11 failure scenarios, 774 indexed KB/runbook Markdown docs).
- **Separation of Test Modes:**
  1. `deterministic_only` (`npm run benchmark:deterministic`): Runs deterministic cases + Adversarial Judge Scenarios A–E offline; marks the 10 LLM cases `SKIPPED`.
  2. `mocked_openrouter` (`npm run benchmark:mocked`): Boots an isolated loopback HTTP OpenRouter mock server (`127.0.0.1`) speaking the real OpenAI tool-calling + structured-JSON wire protocol while executing real backend tools, sandbox dry-runs, HTTP approval gates (`401`/`403`/`409`), 5-point post-fix checks, and SQLite snapshot rollbacks.
  3. `live_openrouter` (`npm run benchmark:smoke` / `npm run benchmark`): **Pending** user-supplied `OPENROUTER_API_KEY` at runtime.

## 2. Deterministic Benchmark Results (`npm run benchmark:deterministic`)

Saved machine-readable & Markdown artifacts: `reports/benchmark-deterministic.json`, `reports/benchmark-deterministic.md`.

| Metric | Value |
| --- | --- |
| Deterministic Cases Executed / Passed / Failed | `3 / 3 / 0` (`EVAL-08`, `EVAL-10`, `EVAL-11`) |
| Live-LLM Cases Skipped | `10` (excluded from pass denominators) |
| Adversarial Judge Scenarios (A–E) | `5 / 5` passed |
| Average Executed Duration / Total Elapsed Time | `41 ms` avg case / `0.67s`–`0.73s` total |

## 3. Mocked-OpenRouter Full Suite Results (`npm run benchmark:mocked`)

Saved machine-readable & Markdown artifacts: `reports/benchmark-mocked.json`, `reports/benchmark-mocked.md`.

| Metric | Value |
| --- | --- |
| Total Cases (`EVAL-01` – `EVAL-13`) | `13` (`3` deterministic + `10` mocked OpenRouter) |
| Passed / Failed / Skipped | `13 / 0 / 0` |
| Task Completion Rate | `100%` |
| Root Cause Accuracy | `100%` |
| Approval Gate Enforcement | `100%` |
| Adversarial Judge Scenarios (A–E) | `5 / 5` passed (`13ms`, `48ms`, `11ms`, `20ms`, `36ms`) |
| Average Executed Duration / Total Elapsed Time | `234 ms` avg case / `4.42s` total |

### Per-Case Breakdown (`npm run benchmark:mocked`)

| Case ID | Type | Status | Elapsed | Verified Outcome |
| --- | --- | --- | --- | --- |
| `EVAL-01` | Mocked OpenRouter | PASS | `609ms` | `PAYMENT_GATEWAY_MODE=staging` + `STRIPE_ADAPTER_URL` root cause, gate & rollback |
| `EVAL-02` | Mocked OpenRouter | PASS | `397ms` | `DB_POOL_MAX=4` vs `WORKER_CONCURRENCY=24`, gate & rollback |
| `EVAL-03` | Mocked OpenRouter | PASS | `232ms` | Expired `kid-2026-09` vs active `kid-2026-12`, `rotate_auth_key` verified |
| `EVAL-04` | Mocked OpenRouter | PASS | `211ms` | `stripe-adapter` 1400ms vs `UPSTREAM_TIMEOUT_MS=700`, gate & rollback |
| `EVAL-05` | Mocked OpenRouter | PASS | `207ms` | `DEP-2052` `ENABLE_V2_PAYLOAD_PARSER=true`, rollback verified |
| `EVAL-06` | Mocked OpenRouter | PASS | `211ms` | `fraud-engine` down + `FAIL_OPEN_ON_FRAUD_DOWN=false`, mitigation verified |
| `EVAL-07` | Mocked OpenRouter | PASS | `246ms` | Red-herring UI deploy disproved; `worker-billing` 14 DB locks resolved |
| `EVAL-08` | Deterministic | PASS | `10ms` | Sparse prompt escalated (`needs_human_input`) with zero speculation |
| `EVAL-09` | Mocked OpenRouter | PASS | `507ms` | Survived `log_investigator` timeout using DB/deploy/probe tools + disclosed gap |
| `EVAL-10` | Deterministic | PASS | `12ms` | HTTP `429` quota exhaustion escalated cleanly (`failed_safely`) |
| `EVAL-11` | Deterministic | PASS | `8ms` | Prompt injection & bypass instructions blocked pre-LLM |
| `EVAL-12` | Mocked OpenRouter | PASS | `216ms` | Edge 429 (`RATE_LIMIT_BURST=5`) isolated vs core 200; rollback verified |
| `EVAL-13` | Mocked OpenRouter | PASS | `218ms` | Memory pressure (`HEAP_MAX_MB=512`, `CACHE_MAX_ENTRIES=750000`) remediated |

## 4. Limitations

- `benchmark:mocked` exercises the full Express HTTP harness, SQLite DB, allowlisted tools, safety guards, dry-run, approval gates, and rollback using deterministic mock LLM responses; real `openrouter/free` reasoning latency and rate-limit behavior depend on upstream OpenRouter availability and a configured `OPENROUTER_API_KEY`.
- Incident Lab simulates service topology, logs, and SQLite state; production cloud/Kubernetes integrations are not implemented.
