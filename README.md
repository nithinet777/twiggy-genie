# Twiggy Genie

Safe, diet- and allergen-checked Indian food ordering across **6 cities** (120 restaurants, 3,000 dishes) powered by a Commerce REST API, a remote **MCP server at `/mcp`**, and **Genie** — an ordering agent that enforces safety and confirmation rules in code.

## Features
- **Strict server-enforced safety invariants:** Allergen normalisation (`peanut`/`groundnut`, `dairy`/`milk`/`lactose`, etc.), 4 diets (`jain`, `veg`, `eggetarian`, `nonveg`), fail-closed on missing/unknown data, session-level cart tightening, `is_open` availability enforcement with optional IST open-hours checks (including overnight `18:00-02:00`), and zero raw description leaks.
- **Remote MCP server (`/mcp`):** Official `@modelcontextprotocol/server` v2.6.0, stateless Streamable HTTP with 2025-era fallback enabled, Zod 4 input **and** output schemas, tool annotations, structured `{code, message, how_to_fix}` errors.
- **Exact 8 MCP tools:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Two-step atomic confirmation:** Single-use 5-minute `confirmation_id` bound to a SHA-256 cart hash, consumed atomically in one Postgres transaction. Totals above ₹2,000 require a second explicit yes with `acknowledged_total`.
- **Genie web app:** Warm Indian food UI (light & dark themes), desktop split chat + live cart, mobile sticky cart bar + bottom sheet, expandable tool traces, dish cards, preview countdown, live SSE order tracking timeline, order history with "Order again", and `/connect` token management.
- **Lazy order simulator:** Serverless timestamp-based status progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with cancellation allowed only before `PREPARING`.

## Quick Start (Local)
```bash
npm install
cp .env.example .env.local
# Add GOOGLE_GENERATIVE_AI_API_KEY (optional for manual ordering & MCP tests).
# Leave DATABASE_URL empty to use embedded real Postgres (PGlite) locally.
npm run db:seed
npm run dev
```

Demo account on the sign-in screen: click **"Try demo account"** (`demo@twiggy-genie.local`, Bengaluru, Vegetarian, No Peanuts, ₹400 budget).

## Live Deployment

Production: [https://twiggy-genie-mu-kohl.vercel.app](https://twiggy-genie-mu-kohl.vercel.app). Its `/api/health` endpoint reports PostgreSQL and the seeded 120 restaurants / 3,000 dishes.

## Restaurant availability

Ordering is blocked whenever the dataset's `is_open` value is `false`. This is the default and preserves the dataset contract even when automated checks run outside a restaurant's nominal service window. To additionally enforce `open_hours` in Asia/Kolkata (including overnight ranges), set `ENFORCE_OPEN_HOURS=true`; it defaults to `false` in `.env.example`.

The seed preserves dataset IDs verbatim: `get_menu` accepts `R001` and `add_to_cart` accepts `D0001`. `npm run eval` always runs all 40 rows in `data/intents.json`; it fails fast if the dataset does not contain exactly 40 distinct intent IDs.

## Scripts
- `npm run typecheck` — strict TypeScript check (`tsc --noEmit`)
- `npm run lint` — ESLint
- `npm test` — Vitest domain, confirmation-gate, and real Postgres integration/concurrency tests
- `npm run build` — Production Next.js build
- `npm run db:seed` — Idempotent seed (120 restaurants, 3,000 dishes, flags 8 injected descriptions)
- `npm run mcp:e2e -- <baseUrl>` — Full MCP order lifecycle + 15 adversarial tasks
- `npm run eval` — Runs all 40 dataset intents plus multi-turn cart-edit and high-value exact-total checks against `/api/chat` and DB state. Set `EVAL_BASE_URL` to target another deployment.

## Connecting MCP Clients

### 1. Get a Bearer Token
Either sign in and visit **`/connect`**, or call the eval contract:
```bash
curl -X POST https://<your-app>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":400}'
```

### 2. MCP Inspector
```bash
npx @modelcontextprotocol/inspector \
  --transport http \
  --server-url https://<your-app>/mcp \
  --header "Authorization: Bearer <TOKEN>"
```

### 3. Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-app>/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN>"
      }
    }
  }
}
```

### 4. Claude Desktop (via `mcp-remote`)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<your-app>/mcp",
        "--header",
        "Authorization: Bearer <TOKEN>"
      ]
    }
  }
}
```

## Architecture & Docs
- [docs/SPEC.md](docs/SPEC.md) — Phase 0 audit of dataset, 40 intents, and 8 prompt injections
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Diagrams, layering, confirmation gate, and scale trade-offs
- [docs/DECISIONS.md](docs/DECISIONS.md) — Product & engineering decisions log
- [docs/PROGRESS.md](docs/PROGRESS.md) — Live build checklist
- [docs/FAILURES.md](docs/FAILURES.md) — Eval failure root-cause log (updated after running `npm run eval`)

## Known Limits
- `intents.json` has 40 entries built from 13 unique templates; some city/cuisine combos have 0 matches in the seed dataset (e.g. 0 Biryani in Pune/Delhi, 0 soy-free Chinese anywhere).
- Refusal checks in the eval are keyword-based, and 40 intents (13 templates) are a small sample.
- In-memory rate limiter is single-instance (suitable for hackathon traffic; move to Redis at scale).

## Eval results (25 Dec 2026, live deployment, gemini-3.5-flash-lite, 1 run)
| Metric | Result |
|---|---|
| Task success | 37/40 (2 logic failures, 1 network error) |
| Constraint violations | 0 |
| Average tool calls | 2.48 |
| Latency p50 / p95 | 17.9 s / 42.9 s |
| Estimated cost per task | $0.0031 |
| Multi-turn cart edit, above-₹2,000 confirmation | Passed |

First strict run: 25/40. The main fix: "yes" did not place the order.
Refusal checks are keyword-based; open requests pass if options are listed.

Open issues: one request asked a question instead of previewing; one hit a long
tool loop and replied "Done." without adding anything.

## Screenshots
![Order preview](docs/screenshots/preview.jpg)

![Order tracking](docs/screenshots/order.jpg)
![Diet refusal](docs/screenshots/refusal.jpg)