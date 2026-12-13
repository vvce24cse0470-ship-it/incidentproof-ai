# IncidentProof AI — Deployment Guide

This guide covers deploying IncidentProof AI as a single-origin Node.js + Vite production web service using free or low-cost hosting options.

---

## 1. Production Build & Start Verification (Local Windows PowerShell)

```powershell
# 1. Build frontend production bundle into dist/
npm run build

# 2. Start production Express server (serves /api/* + dist/ on PORT, default 3000)
npm start

# 3. Verify health endpoint
Invoke-RestMethod http://localhost:3000/api/health
```

Expected `/api/health` response includes:
- `status: "ok"`
- `aiProvider: "openrouter"`
- `configuredModel: "openrouter/free"`
- `openrouter.isFreeModel: true`
- `kbDocs: 774`

---

## 2. Free / Low-Cost Deployment Options

### Option A: Render Web Service (Blueprint Included — `render.yaml`)
`render.yaml` is preconfigured for Render's **Free** Node web service tier:
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`

**Important Ephemeral Filesystem Limitation (Free Tier):**
Render's free web service tier uses an ephemeral filesystem (`/tmp/incidentproof.db`). Data created at runtime (investigations, approvals, reviewer accounts) resets when the instance spins down or redeploys; on boot, IncidentProof AI automatically re-indexes the 774 Markdown docs, re-seeds initial tickets, and initializes the Incident Lab. For persistent SQLite across restarts, upgrade to a Render Disk (or Railway/Fly.io volume) mounted at `/data` and set `DB_PATH=/data/incidentproof.db`.

### Option B: Docker Container (Fly.io / Railway / Cloud Run / Self-Hosted)
A multi-stage-ready `Dockerfile` and `.dockerignore` are included:
```powershell
docker build -t incidentproof-ai .
docker run -p 3000:3000 `
  -e AI_PROVIDER=openrouter `
  -e OPENROUTER_API_KEY=sk-or-v1-your-key `
  -e OPENROUTER_MODEL=openrouter/free `
  -e REVIEWER_PASSCODE=your-strong-passcode `
  -v incidentproof_data:/data `
  incidentproof-ai
```

---

## 3. Server-Side Environment Variable Checklist

Never use a `VITE_` prefix for any secret or API key.

| Variable | Required | Default / Example | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes (prod) | `production` | Serves built `dist/` bundle |
| `PORT` | Platform-set | `3000` | Express HTTP port |
| `AI_PROVIDER` | Yes | `openrouter` | Active LLM provider (`openrouter` or `gemini`) |
| `OPENROUTER_API_KEY` | For live AI | `sk-or-v1-...` | Server-side OpenRouter API key |
| `OPENROUTER_BASE_URL` | No | `https://openrouter.ai/api/v1` | OpenRouter API base URL |
| `OPENROUTER_MODEL` | Yes | `openrouter/free` | Must be `openrouter/free` or a `:free` model |
| `OPENROUTER_TIMEOUT_MS` | No | `45000` | Per-request timeout in ms |
| `OPENROUTER_INVESTIGATION_TIME_BUDGET_MS` | No | `180000` | Total OpenRouter investigation wall-clock budget in ms |
| `REVIEWER_PASSCODE` | Recommended | (secret string) | Protects SRE approval/rollback endpoints |
| `DB_PATH` | Optional | `./incidentproof.db` | SQLite database file path |
| `APPROVAL_TTL_MINUTES` | No | `30` | Expiration window for pending approvals |
| `MANUAL_BASELINE_MINUTES` | No | `28` | Illustrative baseline minutes for time-saved display |
| `TOOL_TIMEOUT_MS` | No | `8000` | Per-diagnostic-tool deadline in ms |

---

## 4. Post-Deployment Verification Steps

1. `GET https://<your-app>/api/health` -> verify `status: "ok"`, `aiProvider: "openrouter"`, `configuredModel: "openrouter/free"`.
2. `GET https://<your-app>/api/provider/status?probe=1` -> verify `available: true` (if `OPENROUTER_API_KEY` is configured).
3. Open `https://<your-app>/` in a browser -> verify zero console errors and all 7 navigation views load.
4. Run **Adversarial Judge Mode (A–E)** (`5/5` pass) and **Run Mocked OpenRouter Check (13)** (`13/13` pass) in **SRE Benchmark Suite**.
5. Verify `POST /api/approvals/APR-TEST/approve` without session cookie returns `HTTP 401`.
