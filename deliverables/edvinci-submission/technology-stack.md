# Technology Stack

| Category | Technology | Purpose |
| --- | --- | --- |
| **Frontend** | React 19, TypeScript, Tailwind CSS v4, Lucide React | Enterprise dark observability UI, interactive SVG topology & Evidence Graph |
| **Build Tooling** | Vite 8, `tsx` | Fast dev middleware & optimized production static bundle |
| **Backend Server** | Node.js 22+, Express 4, `dotenv` | REST + SSE streaming API, controlled Incident Lab endpoints, security headers |
| **Database & Search** | Built-in `node:sqlite` (WAL), SQLite FTS5, TF-IDF Cosine + RRF | Persistent lab/audit/approval state and hybrid search across 774 Markdown docs |
| **AI Provider** | OpenRouter Chat Completions API (`openrouter/free`) | Structured JSON generation & OpenAI-compatible tool calling with free-tier policy |
| **Auth & Crypto** | Node `crypto` (`scryptSync`, `timingSafeEqual`, SHA-256) | Reviewer passcode hashing, session tokens, approval `proposalHash` & idempotency |
| **Exports & Parsing** | `jspdf`, `jszip`, `gray-matter` | Incident Markdown/PDF/CSV/JSON reports, sanitized ZIP export, Markdown frontmatter parsing |
