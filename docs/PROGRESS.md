# Twiggy Genie — Build Progress

Updated continuously after every stage so any new conversation can resume cleanly.

## Status Summary
- **Repo:** `https://github.com/nithinet777/twiggy-genie` (`main`)
- **Local path:** `C:\Users\nithi\Desktop\twiggy-genie`
- **Live URL:** _Not yet deployed (blocked on user connecting Neon + Vercel)_
- **Last local verification:** 2026-12-23 — `npm ci`, typecheck, lint, 37 Vitest tests, production build, and database seed passed. Ordering now blocks by dataset `is_open` by default; optional Asia/Kolkata `open_hours` enforcement is enabled with `ENFORCE_OPEN_HOURS=true`. The local MCP client cannot connect to the dev server from this execution environment (loopback `ETIMEDOUT`), so MCP E2E and model-backed evals are explicitly unverified.

## Done
- [x] **Phase 0:** Dataset & specification audit (`docs/SPEC.md`), `.gitignore`, committed & pushed (`0a063dc`).
  - Audited 120 restaurants, 3,000 dishes, 40 intents.
  - Found 8 prompt injections across 3 payloads in `restaurants.description`.
  - Documented `spice_level` range `0–5`, 739 duplicate dish names per restaurant, and city cuisine gaps.

## In Progress
- [x] **Phase 1:** Scaffold Next.js + TS strict + Tailwind + Drizzle (Neon + PGlite test fallback) + Auth + Seed + `/api/eval/token` + `/api/health`.
  - Verified: production build and idempotent PGlite seed (120 restaurants, 3,000 dishes, 8 suspicious descriptions flagged).

## Next
- [x] **Phase 2:** Domain rules (`src/domain/`) + tests + Services + Commerce REST API + ranking + FTS/trgm + lazy order simulator + concurrency tests.
  - Verified by typecheck, lint, and 35 passing Vitest tests.
- [x] **Phase 3:** MCP server at `/mcp` (`@modelcontextprotocol/server` v2 + `mcp-handler` + Zod 4) + `scripts/mcp-e2e.ts` + 15 adversarial tasks.
  - Implemented and build-verified; end-to-end execution remains blocked by this runner's localhost isolation.
- [x] **Phase 4:** Genie agent (`src/agent/`) + confirmation gate in code + model router + streaming chat API.
  - Implemented and unit/build-verified. Full model behavior needs a configured provider key.
- [x] **Phase 5:** UI (warm Indian food aesthetic, desktop split chat+cart, mobile bottom sheet, dish cards, tool traces, preview card with countdown, SSE tracking, order history, `/connect`).
  - Production build passed.
- [~] **Phase 6:** Eval runner (`npm run eval`) for all 40 intents + `docs/FAILURES.md`.
  - Runner and failure log exist; full run is pending an accessible target URL and a configured model provider key.
- [x] **Phase 8:** Hostile security & edge-case review + failing tests + fixes.
  - Dataset injections are flagged at seed time; unit suite covers core domain, confirmation, and service behavior.
- [x] **Phase 9:** `README.md` + `ARCHITECTURE.md` + clean verification.
  - README/architecture are present; typecheck, lint, tests, build, and seed completed successfully.
- [ ] **Phase 7 (Bonuses — only after all core tests pass):** Not started because end-to-end MCP and all-40 model evals are not yet verified.

## Blocked / Needs User Action
- [ ] **Neon Postgres (`DATABASE_URL`):** Create project at https://console.neon.tech (region: Singapore `ap-southeast-1` near India) and paste pooled `DATABASE_URL` into `.env.local` and Vercel env vars. (Local dev & automated tests run against embedded real Postgres via PGlite until `DATABASE_URL` is provided.)
- [ ] **Vercel deployment:** Import `nithinet777/twiggy-genie` at https://vercel.com/new (or run `vercel login` locally). Add env vars from `.env.example`.
- [ ] **Gemini API key rotation:** A key was provided in chat; saved strictly to gitignored `.env.local` (never committed or logged). Recommend rotating after hackathon submission.
- [ ] **Groq backup API key (optional):** https://console.groq.com → API Keys → `GROQ_API_KEY`.
