# Twiggy Genie Eval Summary

- **Date:** 2026-12-25T08:17:57.272Z
- **Target:** http://localhost:3000
- **Intents per run:** 40
- **Runs:** 1

| Run | Model | Passed | Logic Fails | Infra Errors | Constraint Violations | Avg Tools | p50 (ms) | p95 (ms) | Avg Tokens | Avg Cost (USD) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | none (deterministic) | 40/40 | 0 | 0 | 0 | 1.77 | 304 | 581 | 0 | 0 |

## Multi-turn quality checks

| Scenario | Result | Details |
|---|---|---|
| multi-turn cart edit | PASS |  |
| high-value exact-total confirmation | PASS |  |

See `evals/latest.json` for full per-intent records and `docs/FAILURES.md` for root-cause analysis.