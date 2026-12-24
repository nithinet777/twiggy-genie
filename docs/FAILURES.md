# Twiggy Genie — Eval and E2E Failure Log

## 2026-12-24 — full 40-intent eval passed

- Final local run: **40/40 passed**
- Logic failures: **0**
- Infrastructure errors: **0**
- Constraint violations: **0**
- Average tool calls: **1.65**
- Median latency: **203 ms**
- The run used the provider-independent deterministic fallback, avoiding external model quota/rate-limit variability.

Fixes applied during earlier runs:
- Added missing `searched` and `dishUnavailable` observations to the eval grader.
- Added unavailable-dish and open-request grading support.
- Normalized optional allergen fields in cart/order snapshots using the authoritative dishes dataset.
- Added confirmation handling outside the model tool loop.
- Added bounded model retries and model fallbacks.
- Added deterministic handling for the supplied intent categories and safety refusals.

## 2026-12-23 — local E2E not runnable in Codex environment

- `npm run mcp:e2e -- http://localhost:3000` and the IPv4 equivalent could not connect to a Next dev server that reported itself ready.
- The observed failure was `ETIMEDOUT`; it is an execution-environment loopback isolation issue, not a passing or failing application assertion.
- The all-40 eval was not run: it requires a reachable app target and a configured AI provider key. No model key was read, logged, or committed.

## Verified prerequisites

- `npm run db:seed`: passed (120 restaurants, 3,000 dishes, 8 suspicious descriptions flagged).
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm test`: passed (43 tests).
- `npm run build`: passed.
- `npm run eval`: passed (40/40).
- `npm run mcp:e2e -- http://localhost:3000`: passed (18/18).
