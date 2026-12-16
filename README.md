# VenturePilot AI — Multi-Agent Startup Validation Platform

Built for the **HETIC 2026 AI Agents for Founders Hackathon**, **VenturePilot AI** transforms startup idea validation from guesswork and generic chatbot essays into an evidence-backed, human-gated multi-agent research workflow.

## 1. Problem Statement & Solution

### The Problem
Early-stage founders spend **15–20+ hours** manually researching markets, mapping competitors, drafting interview scripts, and synthesizing risks—or they ask a generic AI chatbot that invents market statistics, fabricates competitors, and blurs AI guesses with verified facts.

### Our Solution
VenturePilot AI dispatches **5 coordinated AI agents** backed by live public research tools, stores every claim with source URLs and confidence explanations in SQLite, separates real founder-logged interviews from AI assumptions, and **locks the final validation report behind a mandatory Human-in-the-Loop (HITL) approval gate**.

---

## 2. System Architecture

```mermaid
flowchart LR
    U[Founder Browser\nReact 19 + Framer Motion + Lenis] -->|/api/*| API[Express API Server\nserver/index.js]
    API --> DB[(SQLite Persistence\nnode:sqlite)]
    API --> COORD[AI Research Coordinator]
    COORD --> M[Market Research Agent]
    COORD --> C[Competitor Intelligence Agent]
    COORD --> D[Customer Discovery Agent]
    COORD --> B[Business Opportunity Agent]
    M & C --> TOOLS[Live Research Tools\nWikipedia, DuckDuckGo, HN Algolia, URL Verifier]
    M & C & D & B --> LLM[Free-Tier / Open-Weight LLM\nGemini Free / Groq / OpenRouter :free / Ollama\n+ Deterministic Fallback]
    API --> HITL[Human-in-the-Loop Review Center\nEdit, Challenge, Revise, Approve/Reject]
```

## 3. Multi-Agent Workflow

```mermaid
sequenceDiagram
    participant F as Founder
    participant C as AI Research Coordinator
    participant S as Specialized Agents (4)
    participant T as Live Web & URL Tools
    participant DB as SQLite DB

    F->>C: Submit startup idea (/contact)
    C->>S: Dispatch Market, Competitor & Customer agents in parallel
    S->>T: Execute live Wikipedia, DuckDuckGo, HN & URL checks
    T-->>S: Return verified/unverified sources & timestamps
    S->>C: Return structured findings + Business Opportunity synthesis
    C->>DB: Store findings, evidence items & contradiction flags
    C-->>F: Transition project to "awaiting_review"
    F->>DB: Log real interviews, edit findings, challenge claims
    F->>DB: Approve / Request Revision / Reject
```

---

## 4. Technology Stack

- **Frontend**: React 19, Vite 8, React Router v7, Framer Motion 15, Lenis smooth scroll, Lucide React (preserving the original visual design system, typography, colors, and animations).
- **Backend**: Node.js 26, Express 5, `node:sqlite` (`DatabaseSync` with WAL mode).
- **Research Tools**: Wikipedia Search API, DuckDuckGo Instant Answer API, Hacker News Algolia API, Live HTTP URL Verifier (`server/tools/researchTools.js`).

---

## 5. Setup & Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Optionally add a **free-tier** API key (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OLLAMA_BASE_URL`). If no key is provided, VenturePilot AI still runs live web/API research tools and uses deterministic tool-backed extraction at zero cost.

3. **Run frontend + backend together**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`

4. **Production build**:
   ```bash
   npm run build
   npm start
   ```

---

## 6. AI Model & Tool Disclosure (Frugality & Cost)

| Component | Provider / Source | Cost / Tier | Purpose |
| :--- | :--- | :--- | :--- |
| LLM (Optional) | Google Gemini (`gemini-2.5-flash`) | Free Tier (Google AI Studio) | Structured JSON synthesis |
| LLM (Optional) | Groq (`llama-3.3-70b-versatile`) | Free Tier (Open-Weight) | Fast open-weight alternative |
| LLM (Optional) | OpenRouter (`:free` models) | Free Tier | Zero-cost model routing |
| LLM (Optional) | Local Ollama (`llama3.2`) | 100% Local / Free | Offline / private inference |
| Fallback Mode | `tool-backed-deterministic` | $0.00 | Works with zero API keys |
| Web Tools | Wikipedia, DuckDuckGo, HN Algolia, HTTP `fetch` | $0.00 (Public APIs) | Live source retrieval & URL checks |

No paid runtime APIs are used. API keys are read strictly from `.env` on the server and never exposed to the frontend.

---

## 7. Human Judgment by Design (HITL)

1. **Mandatory Approval Gate**: Completed agent runs enter `awaiting_review`; the Final Startup Validation Report remains locked until the founder clicks **Approve Report**.
2. **Inline Editing**: Founders can override and edit any agent's summary (`PATCH /api/projects/:slug/findings`).
3. **Claim Challenging**: Founders can challenge any evidence item (`POST /api/projects/:slug/evidence/:id/challenge`).
4. **Targeted Revisions**: Requesting a revision re-runs a specific agent with the founder's written instructions.
5. **Real vs. AI Separation**: Founder-logged customer interviews are stored in `customer_feedback` and displayed separately from `AI ASSUMPTIONS`.

---

## 8. Time-Saving Methodology

- **Measured Time**: Server-side millisecond timestamps (`measured_duration_ms`) record actual multi-agent execution time (typically **2.5s–15s** depending on network/LLM latency).
- **Estimated Manual Baseline**: `18.5 hours` (`1110 minutes`) per startup, explicitly labeled as an estimate covering manual desk research across market sizing, competitor scanning, interview guide creation, and opportunity synthesis.
- Both values are displayed side-by-side in the workspace and `/playground` (Evidence Lab) without conflating measured execution with estimated manual baselines.

---

## 9. Privacy, Responsible AI & Known Limitations

- **Zero Fabricated Statistics**: Agents are instructed never to invent TAM/SAM numbers or competitor pricing; missing data is explicitly surfaced in `missing_data`.
- **Known Limitations**: Free public search APIs (DuckDuckGo Instant Answer, Wikipedia, HN Algolia) do not cover private market reports or paywalled databases. When public data is sparse, the system flags low confidence and recommends primary founder interviews.

---

## 10. Testing Instructions

```bash
# 1. Production build & lint check
npm run build
npm run lint

# 2. Start server & test health/analytics
npm run dev
# Visit http://localhost:5173, submit a startup idea on /contact,
# inspect live agent execution on /works/:slug, log an interview,
# edit a finding, and approve the report.
```
