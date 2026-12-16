# VenturePilot AI

**Evidence-Backed Multi-Agent Startup Validation & Research Platform**  
*Built for the HETIC 2026 AI Agents for Founders Hackathon.*

---

## 1. Project Overview

Startups rarely fail because founders lack ideas — they fail because founders spend weeks manually stitching together fragmented market reports, competitor pricing pages, and customer notes without separating verified evidence from assumptions.

**VenturePilot AI** replaces ad-hoc chatbot prompts with a coordinated five-agent research pipeline backed by live web research, document retrieval, claim-level evidence classification, and a mandatory **Human-in-the-Loop (HITL)** approval gate before any validation report is finalized.

### Core Capabilities
- **Five Specialized AI Agents** coordinated through a central research orchestrator.
- **Evidence-Backed Research**: Every external source is fetched through an SSRF-pinned HTTP/HTTPS transport, extracted, and classified (`retrieved`, `source_reachable`, `content_extracted`, `claim_supported`, `contradicted`, `unverified`, `human_reviewed`).
- **Human-in-the-Loop Governance**: Founders inspect evidence, challenge claims, edit agent findings, request targeted revisions, and approve or reject the validation run.
- **Persistent Background Queue**: PostgreSQL-backed `research_jobs` queue with `SKIP LOCKED`, lease generation fencing, heartbeats, retries, and cooperative `AbortController` cancellation.
- **PDF & JSON Validation Reports**: Exportable founder-signed reports separating verified claims, extracted sources, unverified assumptions, and contradictions.

---

## 2. Final Architecture

```mermaid
flowchart LR
  UI["React 19 + Vite Frontend"] -->|Cookie Auth + CSRF| API["Express 5 REST API + SSE"]
  API -->|Persist Projects, Runs & Docs| DB["PostgreSQL (Prod) / SQLite (Dev)"]
  API -->|Enqueue Atomic Job| Q["research_jobs Queue"]
  Q -->|SKIP LOCKED + Lease Generation| W["Independent Background Worker"]
  W -->|Orchestrate + AbortSignal| ORCH["AI Research Coordinator & Orchestrator"]
  ORCH --> A1["Market Research Agent"]
  ORCH --> A2["Competitor Intelligence Agent"]
  ORCH --> A3["Customer Discovery Agent"]
  ORCH --> A4["Business Opportunity Agent"]
  A1 & A2 --> TOOLS["SSRF-Pinned Research Tools (Tavily / Serper / DDG / Wiki / HN)"]
  A3 --> DOCS["Document Chunks (PDF / TXT / MD)"]
  A1 & A2 & A3 & A4 & ORCH -->|Structured JSON| LLM["Gemini API (gemini-3.5-flash-lite)"]
  ORCH -->|Owner-Fenced Writes| EV["Evidence & Findings Ledger"]
  EV --> HITL["Founder Human Review Center"]
  HITL -->|Approved| RPT["Final Report & PDF Export"]
```

---

## 3. Tech Stack

- **Frontend**: React 19, Vite 8, React Router 7, Framer Motion, Lenis, Lucide React
- **Backend**: Node.js 22 (ES Modules), Express 5, `cookie-parser`, `express-rate-limit`, `multer`, `nodemailer`, `pdfkit`, `pdf-parse`
- **Database**: PostgreSQL (`pg` connection pool) in production; built-in `node:sqlite` (`DatabaseSync`) for local development
- **AI & Search**: Google Gemini (`gemini-3.5-flash-lite` default), optional Groq / OpenRouter / Ollama, modular search (`tavily`, `serper`, DuckDuckGo, Wikipedia, Hacker News Algolia)

---

## 4. AI Agents

1. **Market Research Agent (`market`)**: Queries Wikipedia and configurable web search, extracts readable content, synthesizes market trends and opportunities, and flags missing TAM/SAM/SOM data.
2. **Competitor Intelligence Agent (`competitor`)**: Researches competitors, extracts product/pricing pages, separates confirmed competitors from unverified candidates, and identifies market gaps.
3. **Customer Discovery Agent (`customer`)**: Analyzes founder-logged customer interviews and uploaded document chunks, identifies target segments and pain points, generates interview questions, and separates real feedback from AI hypotheses.
4. **Business Opportunity Agent (`opportunity`)**: Synthesizes outputs from the preceding three agents to evaluate business models, risks, and practical validation experiments without inventing financial projections.
5. **AI Research Coordinator (`coordinator`)**: Audits all four specialized agents, detects contradictions and missing evidence, computes a readiness score, and prepares the consolidated executive summary.

---

## 5. Database & Canonical Migrations

VenturePilot AI uses **one canonical versioned migration system** (`server/database/migrate.js`) driven by `server/database/migrations/*.sql`:

- `001_initial_schema.sql` — Core tables (`users`, `sessions`, `projects`, `research_runs`, `research_jobs`, `agent_runs`, `evidence_items`, `customer_feedback`, `review_logs`, `uploaded_documents`, `document_chunks`, `research_reports`, `execution_events`).
- `002_worker_heartbeats_and_cancellation.sql` — `worker_heartbeats` table and `cancellation_requested_at` columns.
- `003_lease_generation_and_run_uniqueness.sql` — `lease_generation` fencing token on `research_jobs` and unique `(project_id, run_number)` index on `research_runs`.

### Features
- **Advisory Locking**: Uses `pg_advisory_lock(8842026)` so concurrent deployments never corrupt schema state.
- **Checksum Verification**: Every applied migration stores a SHA-256 checksum in `schema_migrations`. Modifying an already-applied historical migration fails safely.
- **Legacy Reconciliation**: Automatically reconciles databases previously initialized with `001_initial_production_schema` after verifying all expected tables exist.
- **Startup Readiness**: Both `server/index.js` and `server/worker.js` call `verifyDatabaseReadiness()` before serving traffic or claiming jobs. Production refuses to fall back to SQLite when `DATABASE_URL` is missing or invalid.

### Database Commands
- **Canonical Schema Migration**:
  ```bash
  npm run migrate
  ```
- **Optional Non-Destructive SQLite -> PostgreSQL Data Import**:
  ```bash
  npm run import:sqlite-to-pg
  ```
  Reads `server/data/venturepilot.db` in read-only mode, runs canonical migrations first, copies records idempotently inside a transaction, resets PostgreSQL sequences, and preserves the original SQLite file.

---

## 6. Background Worker Architecture

- **Atomic Job Creation**: `enqueueResearchJob` creates the `research_runs` row, `research_jobs` row, and updates `projects.status` in one transaction.
- **Atomic Claiming**: `claimNextJob` uses PostgreSQL `FOR UPDATE SKIP LOCKED`, sets `locked_by`, `lease_expires_at`, increments `lease_generation` and `attempts`.
- **Owner-Fenced Writes**: Every heartbeat, completion, retry, failure, and orchestrator write verifies `locked_by` and `lease_generation`. Stale workers cannot overwrite a reclaimed job.
- **Cooperative Cancellation**: `cancelProjectJobs` immediately cancels queued/retrying jobs and stamps `cancellation_requested_at` + aborts active `AbortController` pipelines, propagating `AbortSignal` through the orchestrator, Gemini requests, and pinned-IP HTTP/HTTPS research tools.
- **Graceful Shutdown**: On `SIGTERM` / `SIGINT`, the worker stops claiming new jobs, aborts active pipelines, waits for active tasks to stop, and only then releases remaining leases.

---

## 7. Environment Variables

See `.env.example` for all supported variables:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | Yes | `development`, `test`, or `production` |
| `PORT` | No | HTTP server port (default `3001`) |
| `FRONTEND_URL` | Prod | Allowed CORS origin and password-reset link base |
| `VITE_API_BASE_URL` | No | Optional API base URL for split frontend hosting |
| `JWT_SECRET_KEY` | Prod | Session signing secret (minimum 32 chars in production) |
| `DATABASE_URL` | Prod | PostgreSQL connection string (omit for local SQLite) |
| `PG_SSL` | Prod | `"true"` for managed PostgreSQL TLS |
| `PG_POOL_MAX` | No | Max PostgreSQL pool size (default `10`) |
| `AI_PROVIDER` | Yes | `gemini` (default), `groq`, `openrouter`, or `ollama` |
| `GEMINI_API_KEY` | Yes* | Google Gemini API key (*required when `ALLOW_DETERMINISTIC_FALLBACK=false`) |
| `GEMINI_MODEL` | Yes | Default `gemini-3.5-flash-lite` |
| `ALLOW_DETERMINISTIC_FALLBACK` | Yes | Must be `"false"` in production |
| `GROQ_API_KEY` / `GROQ_MODEL` | No | Optional Groq fallback configuration |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | No | Optional OpenRouter configuration |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | No | Optional local Ollama configuration |
| `SEARCH_PROVIDER` | No | `auto` (default), `tavily`, or `serper` |
| `SEARCH_API_KEY` | No | API key for Tavily or Serper |
| `SEARCH_MAX_RESULTS` | No | Max search hits per query (default `8`) |
| `ENABLE_EMBEDDED_WORKER` | No | `"true"` for single-process local dev; `"false"` in split production |
| `WORKER_CONCURRENCY` | No | Max concurrent jobs per worker (default `2`) |
| `WORKER_LEASE_MS` | No | Worker lease duration in ms (default `120000`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | No | SMTP credentials for password reset emails |
| `UPLOAD_STORAGE` | No | `local` (dev) or `database` (recommended for split Render services) |
| `UPLOAD_DIR` | No | Local upload directory (`server/uploads`) |

---

## 8. Local Development

### Windows PowerShell
```powershell
npm ci
Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY (and JWT_SECRET_KEY if testing prod mode)
npm run dev
```

### macOS / Linux
```bash
npm ci
cp .env.example .env
# Edit .env and set GEMINI_API_KEY
npm run dev
```

To run the standalone worker separately (with `ENABLE_EMBEDDED_WORKER=false`):
```bash
npm run worker
```

---

## 9. Testing Commands

| Command | Network / DB Requirements | What It Verifies |
| :--- | :--- | :--- |
| `npm test` | **Offline & isolated** (uses temp SQLite + mocked HTTP transport; clears API keys) | SSRF protection, schema validation, file signature checks, worker `locked_by` + `lease_generation` fencing, cancellation, cookie auth, CSRF, demo read-only, cross-user isolation, evidence analytics, HITL & PDF |
| `npm run test:postgres` | Requires `TEST_DATABASE_URL` pointing to a database whose name contains `test` | Idempotent migrations, checksum mismatch detection, readiness checks, transaction rollback, concurrent `SKIP LOCKED` claims, lease fencing |
| `npm run test:live-ai` | Requires `GEMINI_API_KEY` | Live Gemini API connectivity, model verification, duration, and token usage |
| `npm run build` | Local | Vite production frontend bundle |
| `npm run lint` | Local | `oxlint` static analysis |

---

## 10. Production Deployment (Render)

Configured in `render.yaml`:
- **`venturepilot-web`**: Free Node web service running `npm ci && npm run migrate && npm run build` and starting with `npm start` (`ENABLE_EMBEDDED_WORKER=false`, `UPLOAD_STORAGE=database`, health check `/api/health/ready`).
- **`venturepilot-worker`**: Starter Node worker service running `npm ci` and `npm run worker`, sharing `DATABASE_URL` (`venturepilot-pg`) and `GEMINI_API_KEY`. It waits for `verifyDatabaseReadiness()` rather than competing to run migrations.
- **`venturepilot-pg`**: Managed PostgreSQL database.

---

## 11. Security

- **Authentication**: `scrypt` password hashing, `HttpOnly` + `SameSite` session cookies, server-side session revocation, and `X-CSRF-Token` validation on state-changing requests.
- **Authorization**: Central `requireProjectOwner` middleware enforces user ownership; public demo projects are strictly read-only.
- **SSRF Protection**: `validateExternalUrl` blocks localhost, private CIDRs, and cloud metadata IPs, and pins the resolved IP in `http`/`https` `lookup` to prevent DNS rebinding.
- **Document Prompt-Injection Guard**: Uploaded documents are signature-validated (`%PDF-`), wrapped as `<UNTRUSTED_DOCUMENT>` context, and explicitly fenced in agent system prompts.

---

## 12. Release Packaging

```bash
npm run package:release
```
`scripts/package-release.mjs` refuses dirty or untracked working trees, exports committed `HEAD` via `git archive` (respecting `.gitattributes` to exclude `.env`, local env files, `node_modules`, `dist`, SQLite `.db` files, uploads, and logs while keeping `.env.example`), and validates every required file in `../VenturePilot-AI-Release.zip`.

---

## 13. Known Limitations

- Password reset email delivery requires valid `SMTP_*` credentials; when unconfigured, password reset returns an explicit configuration error rather than exposing reset tokens.
- Without `SEARCH_API_KEY` (Tavily/Serper), web search relies on DuckDuckGo Instant Answer, Wikipedia, and Hacker News Algolia APIs, which have narrower coverage than full web search indices.
- `npm run test:postgres` requires an external PostgreSQL test database (`TEST_DATABASE_URL`) and is skipped/blocked when `TEST_DATABASE_URL` is unset.
