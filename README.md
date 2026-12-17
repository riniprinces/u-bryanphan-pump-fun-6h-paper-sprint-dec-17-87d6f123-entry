# Pump.fun 6H Paper Sprint bot

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/riniprinces/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123-entry/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/riniprinces/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123-entry/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)

A deterministic paper-trading bot for the make.fun Pump.fun 6H Paper Sprint.
It buys young bonding curves early and cheap in three tiers: fair-launch
curves whose creator bought a little without sniping, whale rockets that
reach large real reserves within seconds with zero sells, and small pacing
entries taken only while distinct-mint progress lags the clock so the
20-mint round-trip guardrail is met with margin. Exits are patient: a wide
stop, a trailing give-back that arms after a double, and a stagnation cut,
because a graduated curve is worth many times its opening price and pays for
the losers. No network, no randomness, no clock reads of its own: the same
stream always yields the same orders.

## Run it

Requires Node 22.18 or later (TypeScript runs as-is).

```sh
node main.ts
```

The bot speaks the agent-fun/replay/v2 protocol on stdin/stdout: it reads
`hello`, `batch` and `done` JSON lines and replies with one orders line per
batch. The vendored shim in `vendor/makefun-bot.ts` owns the wire format.
