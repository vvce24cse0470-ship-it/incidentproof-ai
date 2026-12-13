# System Architecture

See also [../../docs/architecture.md](../../docs/architecture.md).

```text
React 19 UI (Vite + Tailwind CSS v4)
  ├── Incident Lab & Overview  (8 services, 11 fault scenarios, live HTTP probes, Audit Log)
  ├── Investigation Console    (SSE closed-loop plan, tool trace explorer, fault simulation)
  ├── Evidence & Root Cause    (Topology SVG, Evidence Graph, 4-way discipline, MD/PDF/CSV/JSON)
  ├── Remediation & Approvals  (scryptSync auth, SHA-256 hash, dry-run diff, 5-point check, rollback)
  ├── Runbooks & KB            (774 docs indexed in FTS5 + TF-IDF Cosine RRF)
  ├── SRE Benchmark Suite      (13-case eval, Adversarial Judge A-E, mocked OpenRouter, JSON/MD exports)
  └── Memory & Settings        (Verified-only memory policy, baseline, export & language settings)
         │  Same-origin /api/* (HttpOnly cookie + CSRF check)
         ▼
Express 4 API (server.ts + server/routes/api.ts)
         │
         ▼
SRE Investigation Orchestrator (server/agent/orchestrator.ts)
  ├── Pre-LLM Guard (prompt injection, out-of-scope, ambiguity escalation)
  ├── AI Provider Layer (server/agent/llmProvider.ts -> OpenRouter openrouter/free)
  ├── Allowlisted Tools (server/agent/tools.ts + toolSchemas.ts)
  ├── Cross-Tool Contradiction Detector & Verified-Only Memory Matcher
  ├── Sandbox Dry-Run (server/lab/incidentLab.ts)
  └── CitationGuard & Verifier (server/agent/safety.ts)
         │
         ▼
SQLite (node:sqlite WAL) — Tickets, Investigations, Approvals, Audit Log, Lab State & Snapshots
```
