# Twiggy Genie — Eval and E2E Failure Log

## 2026-12-23 — local E2E not runnable in Codex environment

- `npm run mcp:e2e -- http://localhost:3000` and the IPv4 equivalent could not connect to a Next dev server that reported itself ready.
- The observed failure was `ETIMEDOUT`; it is an execution-environment loopback isolation issue, not a passing or failing application assertion.
- The all-40 eval was not run: it requires a reachable app target and a configured AI provider key. No model key was read, logged, or committed.

## Verified prerequisites

- `npm run db:seed`: passed (120 restaurants, 3,000 dishes, 8 suspicious descriptions flagged).
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm test`: passed (35 tests).
- `npm run build`: passed outside the sandbox; the sandbox itself blocks the Windows junction creation Turbopack needs.
