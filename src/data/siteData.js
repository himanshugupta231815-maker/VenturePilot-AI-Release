export const NAV_ITEMS = [
  { label: "Home", path: "/", bg: "#529dff", text: "#030f2e", border: "#529dff", hoverTilt: -4 },
  { label: "About", path: "/about", bg: "#f8f47c", text: "#3d3c00", border: "#f8f47c", hoverTilt: 4 },
  { label: "Ventures", path: "/works", bg: "#53c690", text: "#133324", border: "#53c690", hoverTilt: -4 },
  { label: "Agents", path: "/service", bg: "#e5a0fa", text: "#26132b", border: "#e5a0fa", hoverTilt: 4 },
  { label: "Briefs", path: "/blog", bg: "#ff7373", text: "#331313", border: "#ff7373", hoverTilt: -4 },
  { label: "Lab", path: "/playground", bg: "#b196ff", text: "#201a33", border: "#b196ff", hoverTilt: 4 },
  { label: "Launch", path: "/contact", bg: "#ff742e", text: "#331608", border: "#ff742e", hoverTilt: -4 },
];

export const FOOTER_TILES = [
  { label: "HOME", path: "/", bg: "#529dff", text: "#030f2e", gridSpan: "row1-a" },
  { label: "ABOUT", path: "/about", bg: "#f8f47c", text: "#3d3c00", gridSpan: "row1-b" },
  { label: "VENTURES", path: "/works", bg: "#53c690", text: "#133324", gridSpan: "row2-a" },
  { label: "LAUNCH", path: "/contact", bg: "#ff742e", text: "#331608", gridSpan: "row2-b" },
  { label: "AGENTS", path: "/service", bg: "#e5a0fa", text: "#26132b", gridSpan: "row2-c" },
  { label: "BRIEFS", path: "/blog", bg: "#ff7373", text: "#331313", gridSpan: "row3-a" },
  { label: "LAB", path: "/playground", bg: "#b196ff", text: "#201a33", gridSpan: "row3-b" },
];

export const HERO_MEDIA = {
  cloudBg: "https://framerusercontent.com/images/YC33KD8DtS3mHxa6tDHybM2TI.png?width=2396&height=1013",
  eyeSticker: "/images/stickers/magnifying-glass.svg",
  rainbowSticker: "/images/stickers/ai-nodes.svg",
  heroDashboard: "/images/hero-dashboard.svg",
};

export const PRELOADER_STICKERS = [
  { src: "/images/stickers/lightbulb.svg", w: 110, h: 110 },
  { src: "/images/stickers/ai-nodes.svg", w: 110, h: 110 },
  { src: "/images/stickers/magnifying-glass.svg", w: 110, h: 110 },
  { src: "/images/stickers/analytics.svg", w: 110, h: 110 },
  { src: "/images/stickers/lightbulb.svg", w: 100, h: 100 },
  { src: "/images/stickers/ai-nodes.svg", w: 108, h: 108 },
  { src: "/images/stickers/magnifying-glass.svg", w: 106, h: 106 },
  { src: "/images/stickers/analytics.svg", w: 112, h: 112 },
  { src: "/images/stickers/lightbulb.svg", w: 104, h: 104 },
  { src: "/images/stickers/ai-nodes.svg", w: 108, h: 108 },
];

export const ABOUT_HOME = {
  eyebrow: "What VenturePilot AI does",
  rainbowSvg: "/images/stickers/lightbulb.svg",
  ninetiesSvg: "/images/stickers/ai-nodes.svg",
  heartSvg: "/images/stickers/analytics.svg",
  teamPhoto: "/images/about-collaboration.svg",
};

export const WORKS_PROJECTS = [
  {
    slug: "coldchain-ai-pharma-telemetry",
    title: "ColdChain Guard",
    category: "Supply Chain & BioTech",
    type: "image",
    media: "/images/venture-coldchain.svg",
    summary: "LoRaWAN temperature compliance and excursion validation for independent clinics.",
  },
  {
    slug: "grantpilot-eu-sme-copilot",
    title: "GrantPilot EU",
    category: "FinTech & GovTech",
    type: "image",
    media: "/images/venture-grantpilot.svg",
    summary: "AI eligibility matcher & evidence-linked grant drafting workspace for EU deep-tech founders.",
  },
];

export const HOME_SERVICES = [
  {
    title: "Market Research Agent",
    bg: "#529dff",
    text: "#02091d",
    desc: "Researches target markets, industry trends, and missing data using live public sources with verified URLs.",
    items: [
      "Target Market Analysis",
      "Industry Trend Signals",
      "Missing-Data Flagging",
      "Source URL Verification",
    ],
    image: "/images/blog-market.svg",
  },
  {
    title: "Competitor Intelligence",
    bg: "#ff742e",
    text: "#02091d",
    desc: "Maps relevant competitors, compares positioning and pricing when verified, and highlights market gaps.",
    items: [
      "Competitor Discovery",
      "Verified Pricing Checks",
      "Strengths & Weaknesses",
      "Unserved Market Gaps",
    ],
    image: "/images/blog-competitor.svg",
  },
  {
    title: "Customer Discovery",
    bg: "#53c690",
    text: "#02091d",
    desc: "Identifies buyer segments, generates unbiased interview scripts, and separates real feedback from AI assumptions.",
    items: [
      "Segment Identification",
      "Interview Script Builder",
      "Founder Feedback Log",
      "Fact vs Assumption Split",
    ],
    image: "/images/blog-discovery.svg",
  },
  {
    title: "Business Opportunity",
    bg: "#f8f47c",
    text: "#02091d",
    desc: "Evaluates startup viability, business models, key risks, and practical low-cost validation experiments.",
    items: [
      "Viability Reasoning",
      "Business Model Options",
      "Risk & Assumption Audit",
      "7-Day MVP Experiments",
    ],
    image: "/images/blog-hitl.svg",
  },
  {
    title: "Research Coordinator",
    bg: "#e5a0fa",
    text: "#02091d",
    desc: "Orchestrates all 4 specialized agents, detects contradictions, and gates the final report on human approval.",
    items: [
      "Task Decomposition",
      "Parallel Agent Dispatch",
      "Contradiction Detection",
      "Human Approval Gate",
    ],
    image: "/images/agent-coordinator.svg",
  },
];

export const SUPERPOWERS = {
  row1: [
    { label: "Verified Sources", bg: "#ff742e", text: "#331608" },
    { label: "Human-in-the-Loop", bg: "#529dff", text: "#030f2e" },
    { label: "Zero Fake Stats", bg: "#53c690", text: "#02091d" },
    { label: "Contradiction Checks", bg: "#e5a0fa", text: "#26132b" },
  ],
  row2: [
    { label: "Free-Tier Frugal AI", bg: "#f8f47c", text: "#030f2e" },
    { label: "Live Tool Calls", bg: "#53c690", text: "#02091d" },
    { label: "Fact vs Assumption", bg: "#e5a0fa", text: "#26132b" },
    { label: "Time-Saved Telemetry", bg: "#f8f47c", text: "#030f2e" },
  ],
};

export const HOME_PROCESS = [
  {
    num: "01",
    title: "Intake",
    desc: "Describe your startup idea, target market, and problem.",
    bg: "#53c690",
    text: "#133324",
    svg: "/images/stickers/lightbulb.svg",
  },
  {
    num: "02",
    title: "Research",
    desc: "5 coordinated AI agents run live web & source checks.",
    bg: "#529dff",
    text: "#030f2e",
    svg: "/images/stickers/magnifying-glass.svg",
  },
  {
    num: "03",
    title: "Approve",
    desc: "Inspect evidence, challenge claims, and sign off.",
    bg: "#ff742e",
    text: "#331608",
    svg: "/images/stickers/analytics.svg",
  },
];

export const WHY_US_CARDS = [
  {
    num: "01",
    title: "Evidence First",
    desc: "Every market and competitor claim links to a checked source URL or is flagged unverified.",
    svg: "/images/stickers/magnifying-glass.svg",
  },
  {
    num: "02",
    title: "Human Judgment",
    desc: "Founders edit findings, challenge AI assumptions, and approve reports before finalization.",
    svg: "/images/stickers/lightbulb.svg",
  },
  {
    num: "03",
    title: "Frugal by Design",
    desc: "Runs on free-tier or open-weight models plus zero-cost public research APIs.",
    svg: "/images/stickers/ai-nodes.svg",
  },
  {
    num: "04",
    title: "Real Time Saved",
    desc: "Tracks actual measured agent runtime against transparent manual research baselines.",
    svg: "/images/stickers/analytics.svg",
  },
];

export const METRICS = [
  { value: "~14s", label: "Measured agent run", bg: "#53c690", text: "#133324" },
  { value: "18.5h", label: "Est. manual baseline", bg: "#ff742e", text: "#331608" },
  { value: "100%", label: "Human-gated reports", bg: "#e5a0fa", text: "#26132b" },
];

export const TESTIMONIALS = [
  {
    align: "left",
    bg: "#529dff",
    quote: "Instead of a generic chatbot essay, I got verified competitor links and a clear list of unverified assumptions to test.",
    name: "Market Agent",
    role: "Live Research",
    company: "Wikipedia + DuckDuckGo",
    avatar: "/images/stickers/magnifying-glass.svg",
    sticker: "/images/stickers/analytics.svg",
  },
  {
    align: "right",
    bg: "#53c690",
    quote: "Separating real customer interviews from AI hypotheses stops founders from building the wrong product.",
    name: "Customer Agent",
    role: "Discovery Log",
    company: "Fact vs Assumption",
    avatar: "/images/stickers/lightbulb.svg",
    sticker: "/images/stickers/ai-nodes.svg",
  },
  {
    align: "left",
    bg: "#ff742e",
    quote: "Contradiction detection flags pricing mismatches and missing market data before a single line of code is written.",
    name: "Coordinator",
    role: "Orchestrator",
    company: "Contradiction Audit",
    avatar: "/images/stickers/ai-nodes.svg",
    sticker: "/images/stickers/magnifying-glass.svg",
  },
  {
    align: "right",
    bg: "#e5a0fa",
    quote: "Nothing gets finalized without explicit founder approval, edits, or revision requests.",
    name: "HITL Gate",
    role: "Approval Center",
    company: "Human Judgment",
    avatar: "/images/stickers/analytics.svg",
    sticker: "/images/stickers/lightbulb.svg",
  },
];

export const CTA_BANNER = {
  image: "/images/cta-banner.svg",
  letsGoSvg: "/images/stickers/lightbulb.svg",
  beCoolSvg: "/images/stickers/ai-nodes.svg",
};

export const ABOUT_PAGE = {
  heroImage: "/images/about-collaboration.svg",
  storyImage: "/images/evidence-lab.svg",
  pillars: [
    {
      num: "01",
      title: "Evidence-Backed",
      desc: "Every market claim links to a real URL or is flagged unverified.",
      bg: "#53c690",
      text: "#133324",
      svg: "/images/stickers/magnifying-glass.svg",
    },
    {
      num: "02",
      title: "Human-Gated",
      desc: "Founders edit, challenge, and approve before any report finalizes.",
      bg: "#529dff",
      text: "#030f2e",
      svg: "/images/stickers/lightbulb.svg",
    },
    {
      num: "03",
      title: "Frugal AI",
      desc: "Free-tier & open-weight models plus zero-cost public research APIs.",
      bg: "#ff742e",
      text: "#331608",
      svg: "/images/stickers/ai-nodes.svg",
    },
    {
      num: "04",
      title: "Fast & Honest",
      desc: "Measured agent runtime vs transparent manual baselines.",
      bg: "#f8f47c",
      text: "#3d3c00",
      svg: "/images/stickers/analytics.svg",
    },
  ],
  team: [
    {
      name: "Market Agent",
      role: "Industry & Trends",
      bg: "#529dff",
      text: "#030f2e",
      img: "/images/agent-market.svg",
    },
    {
      name: "Competitor Agent",
      role: "Pricing & Gaps",
      bg: "#53c690",
      text: "#133324",
      img: "/images/agent-competitor.svg",
    },
    {
      name: "Customer Agent",
      role: "Discovery & Pain",
      bg: "#ff742e",
      text: "#331608",
      img: "/images/agent-customer.svg",
    },
    {
      name: "Opportunity Agent",
      role: "Viability & MVP",
      bg: "#e5a0fa",
      text: "#26132b",
      img: "/images/agent-opportunity.svg",
    },
    {
      name: "Coordinator",
      role: "Orchestration & Audit",
      bg: "#529dff",
      text: "#030f2e",
      img: "/images/agent-coordinator.svg",
    },
    {
      name: "Human Founder",
      role: "Final Decision Gate",
      bg: "#53c690",
      text: "#133324",
      img: "/images/about-collaboration.svg",
    },
  ],
};

export const SERVICE_PAGE = {
  thumbsUpSvg: "/images/stickers/lightbulb.svg",
  smileySvg: "/images/stickers/ai-nodes.svg",
  services: [
    {
      title: "Market Research Agent",
      bg: "#529dff",
      text: "#030f2e",
      desc: "Researches target markets, industry trends, and missing data using live public APIs—never inventing TAM/SAM statistics.",
      items: ["Wikipedia & DDG Search", "Trend Extraction", "Missing-Data Flags", "Live URL Checks"],
      image: "/images/blog-market.svg",
    },
    {
      title: "Competitor Intelligence",
      bg: "#ff742e",
      text: "#331608",
      desc: "Discovers competing products and Hacker News discussions, comparing verified pricing and highlighting market gaps.",
      items: ["Competitor Mapping", "Pricing Verification", "Strengths & Weaknesses", "Gap Discovery"],
      image: "/images/blog-competitor.svg",
    },
    {
      title: "Customer Discovery Agent",
      bg: "#f8f47c",
      text: "#3d3c00",
      desc: "Generates unbiased interview questions and organizes real founder-logged interviews separately from AI assumptions.",
      items: ["Buyer Segments", "Interview Scripts", "Founder Feedback Log", "Fact vs Assumption"],
      image: "/images/blog-discovery.svg",
    },
    {
      title: "Business Opportunity Agent",
      bg: "#53c690",
      text: "#133324",
      desc: "Evaluates viability, business models, key risks, and low-cost 7-day validation experiments with clear reasoning.",
      items: ["Viability Audit", "Revenue Models", "Risk Register", "MVP Experiments"],
      image: "/images/blog-hitl.svg",
    },
    {
      title: "AI Research Coordinator",
      bg: "#e5a0fa",
      text: "#26132b",
      desc: "Dispatches tasks across all 4 specialized agents, detects contradictions, and gates finalization on human review.",
      items: ["Parallel Dispatch", "Contradiction Audit", "Readiness Scoring", "HITL Gating"],
      image: "/images/agent-coordinator.svg",
    },
    {
      title: "Evidence & HITL Engine",
      bg: "#b196ff",
      text: "#201a33",
      desc: "Verifies HTTP reachability, tracks confidence reasons, and stores founder edits, challenges, and approvals in SQLite.",
      items: ["Source URL Verifier", "Claim Classification", "Founder Challenge Log", "Audit Trail"],
      image: "/images/evidence-lab.svg",
    },
  ],
  process: [
    {
      num: "01",
      title: "Intake",
      desc: "Enter your startup idea, target market, problem statement, and any customer notes you already have.",
      bg: "#ff742e",
      text: "#331608",
      svg: "/images/stickers/lightbulb.svg",
    },
    {
      num: "02",
      title: "Dispatch",
      desc: "The AI Research Coordinator runs Market, Competitor, Customer, and Opportunity agents with live tools.",
      bg: "#f8f47c",
      text: "#3d3c00",
      svg: "/images/stickers/ai-nodes.svg",
    },
    {
      num: "03",
      title: "Inspect",
      desc: "Review every source URL, confidence reason, contradiction flag, and separation of facts vs assumptions.",
      bg: "#ff7373",
      text: "#331313",
      svg: "/images/stickers/magnifying-glass.svg",
    },
    {
      num: "04",
      title: "Decide",
      desc: "Edit findings, log real customer interviews, request targeted revisions, or approve the final report.",
      bg: "#e5a0fa",
      text: "#26132b",
      svg: "/images/stickers/analytics.svg",
    },
  ],
  faqs: [
    {
      q: "Does VenturePilot AI invent market size numbers or competitors?",
      a: "No. Every agent uses live public research APIs and URL verification. When reliable data is unavailable, it is explicitly flagged in missing_data or marked as an unverified assumption.",
    },
    {
      q: "How does the Human-in-the-Loop approval gate work?",
      a: "After agents finish, the report enters 'awaiting_review'. Founders can edit any agent's summary, challenge claims, add real customer interviews, request a targeted agent revision, or approve/reject the report.",
    },
    {
      q: "Which AI models does VenturePilot AI use?",
      a: "It supports free-tier and open-weight models via environment variables (Google Gemini Free Tier, Groq Llama 3.3 70B, OpenRouter :free, or local Ollama) with a zero-cost tool-backed deterministic fallback.",
    },
    {
      q: "How is time saved calculated?",
      a: "Agent execution duration is measured directly in milliseconds on the server, while the manual desk-research baseline (18.5 hours) is transparently documented as an estimate.",
    },
  ],
};

export const BLOG_POSTS = [
  {
    slug: "evidence-over-ai-hype",
    tag: "mkt",
    category: "Market",
    tagBg: "#529dff",
    tagText: "#030f2e",
    title: "Evidence Over AI Hype in Market Sizing",
    date: "Dec 15, 2026",
    summary: "Why VenturePilot AI refuses to invent TAM/SAM figures and flags missing market data instead.",
    image: "/images/blog-market.svg",
    paragraphs: [
      "Generic AI chatbots are trained to sound confident even when they have no verified data. Ask for a market size and they will often produce a smooth, plausible percentage that traces back to nothing. For an early-stage founder, acting on fabricated market numbers is worse than having no numbers at all.",
      "VenturePilot AI takes a stricter approach: every external claim retrieved by the Market Research Agent must carry a live source URL, retrieval timestamp, and verification status. When free public APIs do not return verified revenue or churn figures, the agent surfaces that gap explicitly in missing_data.",
      "Founders can then decide whether to commission primary interviews or narrow their initial beachhead segment before writing a single line of production code.",
    ],
  },
  {
    slug: "separating-facts-from-assumptions",
    tag: "hitl",
    category: "Judgment",
    tagBg: "#53c690",
    tagText: "#133324",
    title: "Separating Real Interviews From AI Assumptions",
    date: "Dec 12, 2026",
    summary: "How the Customer Discovery Agent keeps founder-logged conversations distinct from model hypotheses.",
    image: "/images/blog-discovery.svg",
    paragraphs: [
      "An AI model can help you prepare unbiased customer discovery questions, but it cannot experience your customer's frustration. Treating AI-generated personas as real customer validation is one of the fastest ways to build something nobody wants.",
      "Inside VenturePilot AI, AI hypotheses are labeled AI ASSUMPTIONS (NOT YET VALIDATED) while actual founder interviews are logged in a dedicated Real Customer Feedback Log persisted in SQLite.",
    ],
  },
  {
    slug: "competitor-gap-verification",
    tag: "comp",
    category: "Strategy",
    tagBg: "#ff742e",
    tagText: "#331608",
    title: "Mapping Competitors Without Inventing Pricing",
    date: "Dec 10, 2026",
    summary: "Using live public search and URL checks to uncover real positioning gaps.",
    image: "/images/blog-competitor.svg",
    paragraphs: [
      "Competitor matrices frequently break down when models guess enterprise pricing tiers. Our Competitor Intelligence Agent checks live public references and explicitly states when pricing is quote-based or unverified in public sources.",
      "This gives founders an honest starting point for positioning and differentiation experiments.",
    ],
  },
  {
    slug: "human-in-the-loop-gating",
    tag: "ai",
    category: "Agents",
    tagBg: "#e5a0fa",
    tagText: "#26132b",
    title: "Why Final Reports Require Human Approval",
    date: "Dec 08, 2026",
    summary: "Designing an approval checkpoint where founders edit, challenge, and sign off.",
    image: "/images/blog-hitl.svg",
    paragraphs: [
      "AI agents should accelerate desk research, not replace founder judgment. VenturePilot AI locks every final validation report and PDF export until the founder inspects evidence, challenges weak claims, and explicitly approves the findings.",
    ],
  },
];

export const PLAYGROUND_DATA = {
  year2026: [
    {
      src: "/images/agent-market.svg",
      note: "Market Agent: Live Wikipedia + DuckDuckGo + URL verification",
      tilt: -2,
    },
    {
      src: "/images/agent-competitor.svg",
      note: "Competitor Agent: Positioning & pricing gap matrix",
      tilt: 1.5,
    },
    {
      src: "/images/agent-customer.svg",
      note: "Customer Agent: Real interviews separated from AI guesses",
      tilt: -1.5,
    },
  ],
  year2025Top: [
    { src: "/images/agent-opportunity.svg", tilt: -1.5 },
    { src: "/images/agent-coordinator.svg", tilt: 2 },
    { src: "/images/evidence-lab.svg", tilt: -1 },
    { src: "/images/blog-market.svg", tilt: 1.5 },
    { src: "/images/blog-hitl.svg", tilt: -2 },
  ],
  year2025Bottom: [
    {
      src: "/images/about-collaboration.svg",
      note: "Coordinated 5-agent pipeline with contradiction audit",
      tilt: 1,
    },
    {
      src: "/images/venture-coldchain.svg",
      note: "Measured AI seconds vs. 18.5h manual baseline",
      tilt: -1.5,
    },
    {
      src: "/images/venture-grantpilot.svg",
      note: "Human-in-the-Loop approval gate before PDF export",
      tilt: 2,
    },
  ],
  dockStickers: [
    "/images/stickers/lightbulb.svg",
    "/images/stickers/ai-nodes.svg",
    "/images/stickers/magnifying-glass.svg",
    "/images/stickers/analytics.svg",
    "/images/stickers/lightbulb.svg",
    "/images/stickers/ai-nodes.svg",
  ],
};

export const CONTACT_PAGE = {
  superbSvg: "/images/stickers/lightbulb.svg",
  highVibeSvg: "/images/stickers/analytics.svg",
};
