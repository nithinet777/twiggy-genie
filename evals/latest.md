# Twiggy Genie Eval Summary

- **Date:** 2026-12-25T08:51:31.464Z
- **Target:** https://twiggy-genie-mu-kohl.vercel.app
- **Intents per run:** 40
- **Runs:** 1

| Run | Model | Passed | Logic Fails | Infra Errors | Constraint Violations | Avg Tools | p50 (ms) | p95 (ms) | Avg Tokens | Avg Cost (USD) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | google:gemini-3.5-flash-lite | 37/40 | 2 | 1 | 0 | 2.48 | 17918 | 42947 | 12051 | 0.003082 |

## Multi-turn quality checks

| Scenario | Result | Details |
|---|---|---|
| multi-turn cart edit | PASS |  |
| high-value exact-total confirmation | PASS |  |

See `evals/latest.json` for full per-intent records and `docs/FAILURES.md` for root-cause analysis.