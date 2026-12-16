# VenturePilot AI — 3-Minute Hackathon Demo Script

## 0:00 – 0:30 | Hook & Problem
- **Screen**: Landing Page (`/`) showing the animated hero (`VALIDATE IDEAS FOUNDERS PROVE`) and the 5 AI Agents section.
- **Narration**:
  > "Founders waste 18+ hours doing fragmented desk research—or ask generic chatbots that hallucinate market sizes and fake competitors. Meet VenturePilot AI: a coordinated 5-agent startup validation platform where every claim is evidence-checked and the founder remains the final decision-maker."

## 0:30 – 1:05 | Live Startup Idea Intake (`/contact`)
- **Action**: Click **Launch Validation** to open `/contact`. Fill in a real startup idea (e.g., *SolarGrid Copilot* targeting *Small commercial warehouses in France*) and click **Launch**.
- **Narration**:
  > "When a founder submits an idea, the AI Research Coordinator dispatches our Market Research, Competitor Intelligence, Customer Discovery, and Business Opportunity agents using live public APIs—Wikipedia, DuckDuckGo, Hacker News, and real HTTP URL verification—running on free-tier or open-weight models."

## 1:05 – 2:00 | Live Workspace, Evidence & Fact vs. Assumption (`/works/:slug`)
- **Action**:
  1. Show **Agent Execution** tab: point out measured duration (`~2.4s`–`14s`), tools called, and Coordinator contradiction detection.
  2. Switch to **Evidence Explorer**: show `VERIFIED_SOURCE` vs `UNVERIFIED` badges, confidence reasons, and clickable URLs. Click **Challenge Claim** on an assumption.
  3. Switch to **Customer Discovery**: show AI assumptions clearly separated from **Real Customer Feedback Log**, and add a live interview note.
- **Narration**:
  > "Notice how VenturePilot never hides uncertainty. Unverified claims are flagged, and real customer interviews logged by the founder are kept strictly separate from AI-generated assumptions."

## 2:00 – 2:40 | Human-in-the-Loop Approval Gate (`/works/:slug` -> Human Review & Report)
- **Action**:
  1. Show that the **Final Startup Validation Report** is currently **LOCKED — Pending Human Approval**.
  2. Edit an agent summary inline, add review feedback, and click **Approve Report** (or demonstrate **Request Revision**).
  3. Show the unlocked **Final Approved Startup Validation Report** and the persistent **Audit Log**.
- **Narration**:
  > "Nothing finalizes without human judgment. Founders can edit findings, challenge claims, request targeted agent revisions, or approve the final report—all persisted in SQLite."

## 2:40 – 3:00 | Time-Saving & Frugality Analytics (`/playground`)
- **Action**: Navigate to **Lab** (`/playground`) to show live telemetry: measured agent seconds vs. estimated `18.5h` manual baseline, verified source ratio, and active free-tier model configuration.
- **Narration**:
  > "VenturePilot AI runs with zero paid runtime APIs, measures real agent execution time honestly against manual baselines, and puts founders in control. Thank you!"
