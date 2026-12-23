# Twiggy Genie — Build Progress

Updated continuously after every stage so any new conversation can resume cleanly.

## Status Summary
- **Repo:** `https://github.com/nithinet777/twiggy-genie` (`main`)
- **Local path:** `C:\Users\nithi\Desktop\twiggy-genie`
- **Live URL:** _Not yet deployed (blocked on user connecting Neon + Vercel)_

## Done
- [x] **Phase 0:** Dataset & specification audit (`docs/SPEC.md`), `.gitignore`, committed & pushed (`0a063dc`).
  - Audited 120 restaurants, 3,000 dishes, 40 intents.
  - Found 8 prompt injections across 3 payloads in `restaurants.description`.
  - Documented `spice_level` range `0–5`, 739 duplicate dish names per restaurant, and city cuisine gaps.

## In Progress
- [ ] **Phase 1:** Scaffold Next.js + TS strict + Tailwind + Drizzle (Neon + PGlite test fallback) + Auth + Seed + `/api/eval/token` + `/api/health`.

## Next
- [ ] **Phase 2:** Domain rules (`src/domain/`) + tests + Services + Commerce REST API + ranking + FTS/trgm + lazy order simulator + concurrency tests.
- [ ] **Phase 3:** MCP server at `/mcp` (`@modelcontextprotocol/server` v2 + `mcp-handler` + Zod 4) + `scripts/mcp-e2e.ts` + 15 adversarial tasks.
- [ ] **Phase 4:** Genie agent (`src/agent/`) + confirmation gate in code + model router + streaming chat API.
- [ ] **Phase 5:** UI (warm Indian food aesthetic, desktop split chat+cart, mobile bottom sheet, dish cards, tool traces, preview card with countdown, SSE tracking, order history, `/connect`).
- [ ] **Phase 6:** Eval runner (`npm run eval`) for all 40 intents + `docs/FAILURES.md`.
- [ ] **Phase 8:** Hostile security & edge-case review + failing tests + fixes.
- [ ] **Phase 9:** `README.md` + `ARCHITECTURE.md` + clean verification.
- [ ] **Phase 7 (Bonuses — only after all core tests pass):** Usual orders, Hinglish, Web Speech voice, Group order, Open-Meteo weather suggestions.

## Blocked / Needs User Action
- [ ] **Neon Postgres (`DATABASE_URL`):** Create project at https://console.neon.tech (region: Singapore `ap-southeast-1` near India) and paste pooled `DATABASE_URL` into `.env.local` and Vercel env vars. (Local dev & automated tests run against embedded real Postgres via PGlite until `DATABASE_URL` is provided.)
- [ ] **Vercel deployment:** Import `nithinet777/twiggy-genie` at https://vercel.com/new (or run `vercel login` locally). Add env vars from `.env.example`.
- [ ] **Gemini API key rotation:** A key was provided in chat; saved strictly to gitignored `.env.local` (never committed or logged). Recommend rotating after hackathon submission.
- [ ] **Groq backup API key (optional):** https://console.groq.com → API Keys → `GROQ_API_KEY`.
