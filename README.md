# VenturePilot AI — Full-Stack AI Startup Validation Platform

Built for the **HETIC 2026 AI Agents for Founders Hackathon**, **VenturePilot AI** is an evidence-backed, human-gated multi-agent startup research and validation platform.

## Architecture Overview

```mermaid
flowchart LR
    UI[React 19 + Vite 8 + Framer Motion\nHttpOnly Cookie + CSRF] -->|/api/*| API[Express 5 API\nRate Limiting + Ownership Auth]
    API --> DB[(SQLite Dev / PostgreSQL Prod\nserver/database/migrations.sql)]
    API -->|Enqueue Job| Q[Persistent Job Queue\nresearch_jobs]
    W[Background Worker\nserver/worker.js] --> Q
    W --> COORD[AI Research Coordinator]
    COORD --> M[Market Research Agent]
    COORD --> C[Competitor Intelligence Agent]
    COORD --> D[Customer Discovery Agent]
    COORD --> B[Business Opportunity Agent]
    M & C --> TOOLS[SSRF-Safe Research Engine\nTavily/Serper + Wikipedia + DDG + HN + Content Extractor]
    M & C & D & B --> LLM[Strict Free-Tier LLM Client\nGemini Free / Groq / OpenRouter / Ollama]
    API --> SSE[SSE Progress Stream\n/api/projects/:slug/events]
    API --> PDF[PDFKit Report Generator\nHuman-Approval Gated]
```

## Key Capabilities Implemented

1. **Authentication & Access Control (`server/middleware/auth.js`, `server/routes/auth.js`)**:
   - Scrypt password hashing (`crypto.scryptSync`) + `sessions` table with HttpOnly cookies (`vp_session`), CSRF protection (`vp_csrf` + `X-CSRF-Token`), session revocation on logout, and rate limiting.
   - No hardcoded demo founder account. Public sample projects (`is_public_demo = 1`) are strictly read-only (`403` on any mutation).
   - Private projects enforce strict `user_id` ownership across all read/write/download endpoints.
   - Password reset uses hashed, single-use, 30-minute expiring tokens delivered via configurable SMTP (`nodemailer`).
2. **Strict AI Model Integration (`server/agents/llmClient.js`)**:
   - Server-side Google Gemini Free Tier (`AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`), plus Groq, OpenRouter `:free`, and Ollama.
   - Strict schema validation per agent with 1 automatic correction retry.
   - `ALLOW_DETERMINISTIC_FALLBACK=false` in production: missing/invalid API keys fail honestly instead of pretending AI ran.
3. **SSRF-Safe Research & Evidence Engine (`server/tools/researchTools.js`)**:
   - Modular search (`SEARCH_PROVIDER` / `SEARCH_API_KEY` for Tavily/Serper, plus Wikipedia, DuckDuckGo, HN Algolia).
   - DNS + IP SSRF validation blocking `localhost`, private CIDRs, cloud metadata (`169.254.169.254`), non-HTTP schemes, and unsafe redirects.
   - Webpage content extraction with 250KB cap, 5.5s timeout, TTL cache, and distinct verification states (`retrieved`, `source_reachable`, `content_extracted`, `claim_supported`, `contradicted`, `unverified`, `human_reviewed`).
4. **Document-Aware Agents & Prompt Injection Guard (`server/services/documentService.js`)**:
   - Supports `.txt`, `.md`, `.csv`, `.json`, and `.pdf` (`pdf-parse`) with extension + magic-byte signature validation.
   - Extracted context is wrapped in `<UNTRUSTED_DOCUMENT>` boundaries and passed to all 4 specialized agents.
5. **Persistent Background Queue & Restart Recovery (`server/worker.js`)**:
   - Durable `research_jobs` queue with optimistic locking, exponential backoff retries, restart recovery, and live SSE progress (`/api/projects/:slug/events`).
   - Preserves full `research_runs` history across retries.
6. **PostgreSQL Production Support (`server/database/migrations.sql`, `server/database/migrateToPg.js`)**:
   - SQLite for local development + PostgreSQL schema & non-destructive `npm run migrate:pg` migration script.
7. **Human-in-the-Loop Review & PDF Reports (`server/services/reportPdf.js`)**:
   - Inline editing, claim challenging, per-agent approval/rejection, full `review_logs` audit trail, and `pdfkit` PDF export gated on human approval.

## Local Setup

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY (or set ALLOW_DETERMINISTIC_FALLBACK=true for offline dev testing)
npm run dev
```

- Standalone worker (optional when `ENABLE_EMBEDDED_WORKER=false`): `npm run worker`
- PostgreSQL migration: `DATABASE_URL=postgres://... npm run migrate:pg`

## Automated Testing

```bash
npm test
npm run build
npm run lint
```

`tests/venturepilot.test.js` verifies SSRF blocking, schema validation, file signature validation, anonymous/cross-user/demo access controls, background job execution, HITL approval, PDF generation (`%PDF-`), and logout session revocation.

## Known Limitations
- Free-tier LLM quotas (e.g. Gemini 15 RPM) may rate-limit concurrent runs; the job queue handles retries with exponential backoff.
- Public search APIs without `SEARCH_API_KEY` (Wikipedia, DuckDuckGo Instant Answer, HN Algolia) return fewer commercial SaaS landing pages than Tavily/Serper.
- SMTP password recovery requires configuring `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in `.env`.
