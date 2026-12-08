# Verification

What was run, and what it showed. 7 and 8 December 2026, at commit `2bc0b14`.

## Commands

| Command | Result |
|---|---|
| `npx vitest run` | 10 files passed, 4 skipped. **72 tests passed**, 29 skipped (the skipped ones need a local validator or a mainnet wallet). |
| `npx vitest run lib/gd/rule.test.ts` | 17 passed: the rule evaluator and the condition parser. |
| `npx vitest run lib/gd/replay.test.ts lib/agent/mcp.replay.test.ts` | 6 passed: the replay, and the AI connector's `replay_rule` tool (it answers with the replay label first, and the test fails if it writes anything or runs the agent). |
| `npx tsc --noEmit -p .` | Clean. |
| `npx tsc --noEmit` in `mobile/` | Clean (run earlier on 7 Dec, before the agent work, which did not touch `mobile/`). |
| `npx eslint` on the changed files | No new problems. Three older errors remain in `Chrome.tsx` (2) and `Match.tsx` (1). |
| `LIMITS_IT=1 npx vitest run onchain` | **25 passed**, 1 skipped, on a local validator (8 Dec, 00:15 WAT). Each refusal is the program's own error. |
| `next build` | Not run locally. It built on Vercel for the deploy of `2bc0b14` (8 Dec), and the live site was checked after it. |

## What the rule tests prove

`lib/gd/rule.test.ts` runs the one function the engine and the replay share.

| Case | Result |
|---|---|
| Team behind, fresh score, odds good enough | Bet. |
| Team level or ahead | Wait, reason "not behind". |
| Already behind when the rule is made | Counts as met (the disclosed meaning of "behind"). |
| Odds below the minimum | No bet; the reason names both odds. |
| Score older than 3 minutes, missing, or game not live | No bet; reason given. |
| Market closed or game over | Rule ends. |
| The minute limit has passed | Rule ends, behind or not. |
| Stake over the per-bet limit | Refused. |
| Bet would pass the daily budget | No bet, to the dollar ($15 used: bet; $16 used: wait). |
| Losses limit reached | Rule ends. |
| A condition the agent does not support ("if Saka scores") | Refused. It is never placed without its condition. |

## What is not tested

- Two servers evaluating one rule at the same moment.
- A server restart between moving money and recording the bet.
- A send that times out.
- A partial fill.
- A rule edited while waiting.
- Any real agent bet, on a price rule or a score rule.

These are the gaps listed in `implementation-status.md`. They are not covered by tests because the behaviour is not built.

## Browser checks (headless Chrome, phone size)

| Check | Where | Result |
|---|---|---|
| Replay, "It bets" | live | One $5 bet in minute 24; "Still behind. Nothing more: the rule places once." |
| Replay, "Odds too low" | live | "Odds are 2.60. The rule wants 3.00 or better." No bet. |
| Replay, "Budget used" | live | "Today's $20 budget is used. $0 left." No bet. |
| Board shows the way in to the replay | live | "An agent that bets for you, inside limits you set. Watch a replay." |
| Feed, 12 posts, newest 37 s old | live | Seen after the 18:25 WAT deploy. |
| "Same bet" from a post | live | Slip opened on "Sevilla win" at 1.46, "Same as Proud Newt, their odds 1.41". |
| Practice bet and cash out | live | Walked through on 6 Dec. **Not repeated after today's changes.** |

## Receipts

Devnet, Sesame Limits (`9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq`): the allowed and refused transactions are linked in the README under "Sesame Limits". There are no mainnet receipts for the limits program, because it is not on mainnet.
