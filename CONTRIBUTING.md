# Contributing to IncidentProof AI

Thank you for your interest in contributing to IncidentProof AI!

## Development Workflow (Windows PowerShell)

1. Fork and clone the repository.
2. Copy `.env.example` to `.env` (never commit `.env`, `.db` files, or API keys).
3. Install dependencies:
   ```powershell
   npm install
   ```
4. Before opening a pull request, verify all checks pass:
   ```powershell
   npm run lint
   npm test
   npm run benchmark:deterministic
   npm run build
   ```

## Engineering Guidelines

- **Free-Tier AI Policy:** Keep `openrouter/free` (or `:free` variants) as the default provider. Never hardcode API keys or introduce automatic paid-model fallbacks.
- **Security Invariants:** Preserve tool allowlisting (`server/agent/toolSchemas.ts`), prompt-injection sanitization, secret redaction, CSRF checks, and authenticated approval gates. Never weaken security checks to make tests pass.
- **Evidence Honesty:** Never fabricate logs, metrics, evidence references, or test outcomes. Keep `server/agent/evaluator.ts` deterministic and transparent.
