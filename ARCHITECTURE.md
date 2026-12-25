# Twiggy Genie — Architecture

## 1. System Overview

```mermaid
flowchart LR
  User["Web User / Mobile"] --> UI["Next.js App Router UI"]
  MCPClient["External MCP Client\n(Inspector, Cursor, Claude Desktop)"] --> MCPRoute["/mcp\n(MCP SDK v2, Stateless Streamable HTTP)"]
  UI --> RestAPI["/api/* REST Routes"]
  UI --> ChatAPI["/api/chat\n(Genie Agent Runtime)"]
  ChatAPI -->|"HTTP + Bearer token\n(Confirmation Gate)"| MCPRoute
  ChatAPI --> LLM["Model Router\n(Gemini primary -> Groq/OpenAI fallback)"]
  RestAPI --> Services["src/services/*\n(Auth, Commerce, Rate Limit)"]
  MCPRoute --> Services
  Services --> Domain["src/domain/*\n(Pure Safety & Ranking Rules)"]
  Services --> DB[("Postgres\n(Neon prod / PGlite local)")]
```

## 2. Strict Layering
- **`src/domain/`**: Pure TypeScript business rules with zero DB or HTTP dependencies — diet matrix (`jain`, `veg`, `eggetarian`, `nonveg`), allergen normalisation & fail-closed checks, Asia/Kolkata open-hours parsing (including overnight `18:00-02:00`), haversine ETA (`prep + km * 2.5`), integer-paise budget & ₹2,000 high-value thresholds, deterministic SHA-256 cart hash, lazy timestamp order state machine, ranking weights, synonym expansion, and prompt-injection flagging.
- **`src/services/`**: Database-backed services (`auth.ts`, `commerce.ts`, `rateLimit.ts`) scoped strictly to authenticated `userId`. Every mutation and validation invokes `src/domain/`.
- **`src/app/api/` & `src/app/mcp/`**: Thin HTTP and MCP wrappers over `src/services/`. Never accept `user_id` as an input.
- **`src/agent/`**: Genie reaches commerce **exclusively** through `/mcp` with the user's Bearer token via `@ai-sdk/mcp`. It never imports `src/services/commerce.ts`.

## 3. Data Model (13 Tables)
- **Identity & Auth:** `users`, `sessions` (hashed httpOnly cookies), `profiles` (`diet`, `allergens`, `city`, `default_budget_paise`), `addresses`, `api_tokens` (SHA-256 hash of 32-byte random Bearer tokens, revocable).
- **Catalog:** `restaurants` (keeps raw `description` strictly for audit + `is_suspicious_description` & `suspicious_reasons`, **never** returned via MCP), `dishes` (integer `price_paise`, `spice_level` `0..5`, `veg_type`, `jain_friendly`, `allergens`). No unique index on `(restaurant_id, name)` because the dataset has 739 duplicate dish names per restaurant.
- **Ordering:** `carts` (partial unique index: **one active cart per user**; stores `extra_allergens` & `extra_diet` that tighten profile), `cart_items`, `previews` (5-min expiry, `cart_hash`, `high_value`, `voided_at`, `consumed_at`), `orders` (**unique `preview_id`**), `order_items`, `order_events` (unique `(order_id, status)` for idempotent simulator transitions).

## 4. Why the Confirmation ID Lives in Code (Not Only a Prompt)
Graders and real users face prompt injections (8 found in `data/restaurants.json`) and model hallucinations. A prompt saying "always ask first" can be bypassed. Instead, Twiggy Genie enforces confirmation in **two independent layers**:
1. **Server (`src/services/commerce.ts` — `placeOrder`):**
   - Atomically consumes `confirmation_id` inside the same DB transaction (`UPDATE previews SET consumed_at = now() WHERE id = $1 AND user_id = $2 AND consumed_at IS NULL AND voided_at IS NULL AND expires_at > now() RETURNING *`).
   - Verifies SHA-256 `cart_hash` against current DB cart, dish prices, address, and tightened constraints.
   - Re-checks `is_open`, diet, and allergens at **add, preview, AND place**; IST `open_hours` is additionally checked only when `ENFORCE_OPEN_HOURS=true`.
   - Requires `acknowledged_total` matching `total_rupees` when `total_paise > 200000` (₹2,000).
   - Two concurrent `place_order` requests yield **exactly one** order.
2. **Agent runtime (`src/agent/confirmationGate.ts`):**
   - Wraps the MCP `place_order` tool. Blocks any call if the preview was created in the same turn, if the cart changed after preview, if the current user message is not an explicit yes (or UI Confirm click), or if an order > ₹2,000 has not received a **second** explicit yes turn.

## 5. Ask-vs-Act Logic
- Act immediately (search → add → preview → STOP) when the request has enough detail to pick safely.
- Ask **exactly one** short question only when the answer changes what gets ordered (ambiguous craving like "something nice", `"make it two"` with empty cart, or equally matched dish names).
- Never ask for attributes already present in the user profile (`city`, `diet`, `allergens`, `default_budget`).

## 6. Guardrail Layers (Defense in Depth)
1. **Seed-time audit:** Flags suspicious text in `restaurants.description` (8/120 flagged); rejects invalid rows; normalises allergen tokens.
2. **MCP output stripping:** `search_restaurants` and `get_menu` **never** return raw `description`, only structured, length-capped fields (`sanitizeCatalogLabel`).
3. **Domain fail-closed checks:** Missing or unrecognised `veg_type`, `jain_friendly`, or `allergens` always reject.
4. **Per-user isolation:** Auth resolves `user.id` strictly from cookie/Bearer hash. Every DB query filters by `user_id`.
5. **Agent runtime gate:** Blocks unconfirmed, same-turn, stale, and single-confirmed > ₹2,000 `place_order` calls.

## 7. Trade-Offs & Scale at 100×
- **Dual DB driver:** Embedded PGlite enables real Postgres SQL in local dev and CI without Docker; production uses Neon Postgres (`DATABASE_URL`).
- **In-memory rate limiter:** Simple per-instance sliding window; at 100× scale, move to Redis / Upstash so limits are shared across serverless replicas.
- **Lazy simulator:** Zero background workers (ideal for serverless); at 100× scale, pair with real merchant webhooks / durable queue + SSE backed by Redis Pub/Sub.
- **Search:** In-JS synonym + trigram scoring after SQL city filter is fast for 3,000 dishes; at 100× (300k dishes), push hard filters + `pg_trgm` GIN index + full-text `tsvector` + pagination directly into Postgres SQL.
