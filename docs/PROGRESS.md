# Twiggy Genie — Build Progress

Updated continuously after every stage so any new conversation can resume cleanly.

## Status Summary
- **Repo:** `https://github.com/nithinet777/twiggy-genie` (`main`)
- **Local path:** `C:\Users\nithi\Desktop\twiggy-genie`
- **Live URL:** https://twiggy-genie-mu-kohl.vercel.app
- **Production health:** `/api/health` reports PostgreSQL, 120 restaurants, and 3,000 dishes.
- **Last verification:** 2026-12-24 — typecheck, lint, 46 Vitest tests, 40/40 dataset eval, two multi-turn quality checks, and 18/18 MCP E2E/adversarial checks passed. The 40/40 and MCP checks were also run against the live deployment before the latest local agent/eval refinements.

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
  - Live verification passed: real MCP client tool discovery, full order/cancel lifecycle, and 15 adversarial scenarios (18 checks total). Preview expiry is covered by the Postgres integration suite.
- [x] **Phase 4:** Genie agent (`src/agent/`) + confirmation gate in code + model router + streaming chat API.
  - Added a server-backed multi-turn quantity edit and exact-total confirmation gate for high-value orders. General open-ended model behavior still needs broader evaluation.
- [x] **Phase 5:** UI (warm Indian food aesthetic, desktop split chat+cart, mobile bottom sheet, dish cards, tool traces, preview card with countdown, SSE tracking, order history, `/connect`).
  - Production build passed.
- [x] **Phase 6:** Eval runner (`npm run eval`) for all 40 intents + `docs/FAILURES.md`.
  - Runs all 40 distinct dataset rows plus multi-turn cart-edit and high-value confirmation checks, including wrong-total rejection. Local run passed 40/40 plus both quality checks.
- [x] **Phase 8:** Hostile security & edge-case review + failing tests + fixes.
  - Dataset injections are flagged at seed time; unit suite covers core domain, confirmation, and service behavior.
- [x] **Phase 9:** `README.md` + `ARCHITECTURE.md` + clean verification.
  - README/architecture are present; typecheck, lint, tests, build, and seed completed successfully.
- [x] **Phase 7 (Bonuses):** Hosted Vercel deployment and Neon PostgreSQL are live.
  - Optional follow-ups: Redis-backed rate limiting and broader model-driven hidden-scenario coverage.

## Remaining Quality Work
- [ ] Run the expanded eval after the latest agent/eval changes are deployed.
- [ ] Add broader model-driven conversations beyond the supplied dataset and focused deterministic scenarios.
- [ ] Consider Redis-backed rate limiting if production traffic grows.
