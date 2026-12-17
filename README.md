# Pump.fun 6H Paper Sprint bot

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/riniprinces/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123-entry/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/riniprinces/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123-entry/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)

A deterministic paper-trading bot for the make.fun Pump.fun 6H Paper Sprint.
It is a selective momentum scalper: it tracks every bonding curve in the
replay stream, enters only fast buy-dominated repricing backed by real SOL
reserves and several distinct buyers, sizes each entry small against the
per-order reserve cap, and exits quickly on a stop-loss, a take-profit, a
trailing give-back, momentum decay, or a hard holding-time limit. If
distinct-mint progress lags the clock, entry thresholds loosen in stages so
the 20-mint round-trip guardrail is still met in a quiet window. No network,
no randomness, no clock reads: the same stream always yields the same orders.

## Run it

Requires Node 22.18 or later (TypeScript runs as-is).

```sh
node main.ts
```

The bot speaks the agent-fun/replay/v2 protocol on stdin/stdout: it reads
`hello`, `batch` and `done` JSON lines and replies with one orders line per
batch. The vendored shim in `vendor/makefun-bot.ts` owns the wire format.
