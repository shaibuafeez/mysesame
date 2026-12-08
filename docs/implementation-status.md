# Implementation status

Written 7 December 2026 from the code, the tests and the live site. Each claim is marked:
**verified** (seen working, with the evidence named), **partial**, **UI only**, or **unknown** (not checked this week).

## The focus of the submission

**Give Sesame a rule for a football game, with a budget, and see exactly when and why it bets or skips.**

Why this and not the social feed: the feed shows other people's public bets on World's markets, which any app could show. A rule that waits for the score, checks the odds and the budget, and explains every skip is Sesame's own code.

What a judge can do without an account: open [mysesame.app/gameday/agent](https://mysesame.app/gameday/agent) and play the replay. It is a made-up match, labelled as simulated, driven by the same decision function the real agent runs.

What is **not** shown: a real agent bet triggered by a real score. That path is built and unit tested but has not been run with real money (see "The score rule" below).

## Claims and evidence

| Claim | Status | Network | Where in the code | Evidence and gaps |
|---|---|---|---|---|
| Sports board with live odds and scores | verified | mainnet data | `lib/gd/worldVenue.ts`, `components/gd/Board.tsx` | Seen on the live site 7 Dec. Markets and scores are World's. |
| Practice bet and cash out, no sign-in | verified | none (browser only) | `components/gd/Demo.tsx`, `lib/gd/demo.ts` | Walked through on the live site 6 Dec. Practice bets live in the browser and never reach a venue. |
| A real bet signed by the user's wallet | partial | mainnet | `components/gd/Ticket.tsx`, `lib/gd/worldVenue.ts` (`quoteBuy`, `execute`) | The quote and the slip are verified. No real bet was placed by us this week; the owner places those. |
| Feed of bets with "Same bet" | verified | mainnet data | `components/gd/Social.tsx`, `lib/gd/worldVenue.ts` (`crowd`) | Live 7 Dec: tapping "Same bet" opened the slip on that side. **The bets are World-wide public fills, not Sesame usage**, and the page now says so. |
| Leaderboard and records | partial | mainnet data | `components/gd/Leaders.tsx`, `lib/gd/worldVenue.ts` | Ranks today's bettors by their week on World. Records only count settled bets, so a busy bettor can show 0-0. |
| Agent: "bet when the odds reach X" | partial | mainnet | `lib/agent/engine.ts`, `lib/gd/agent.ts` (`parseAsk`) | Built before the hackathon. Not exercised with real money this week. |
| Agent: "bet if they go behind" (score rule) | partial | mainnet | `lib/gd/rule.ts` (`evaluate`, `whenIn`), `lib/agent/engine.ts` | **New, 7 Dec.** 17 unit tests and the replay. Never run against a live game or with real money. Football only. |
| Agent replay | verified (live) | none (simulated) | `lib/gd/replay.ts`, `components/gd/AgentReplay.tsx` | Three examples run on the live site on 8 Dec and ended as expected. |
| Replay for AI apps (`replay_rule` over MCP) | verified (unit) | none (simulated) | `lib/agent/mcp.ts` | One test calls the tool through the connector. **Not tried from Claude, ChatGPT or Grok.** It needs the owner's private agent link, like every tool on the connector. |
| Daily budget enforced on Solana (mainnet) | unknown | mainnet | `lib/agent/swig.ts` | The code gives the agent a Swig role capped per day. Proven in a spike before the hackathon; **not re-checked this week**. |
| Sesame Limits program: daily budget and per-bet cap | verified on devnet | **mainnet since 8 Dec, with public allowed and refused transactions; on for new site agents, no site bet through it yet** | `onchain/programs/sesame-limits`, `lib/agent/limits.ts` | Public allowed and refused transactions in the README. 25 program tests passed on a local validator on 8 Dec. Mainnet run: `onchain/mainnet-proof.json`. |
| Per-bet size, sports list, stop after losses | verified (unit) | server | `lib/gd/rule.ts`, `lib/gd/agent.ts` | Checked by Sesame's server, not by a program. |
| Pause the agent | partial | server | `app/api/gd/agent/[action]/route.ts` | Pausing stops new bets on the server. Revoking on chain is not wired into the Agent page. |
| Perps on Phoenix and Jupiter | partial | mainnet | `lib/perps/phoenix.ts`, `lib/perps/perps.ts` | Order building and simulation exist. No real trade placed by us this week. |
| Live rooms with camera | partial | Cloudflare | `infra/live-worker`, `components/gd/Room.tsx` | Camera check verified on phone and laptop. Two real accounts in one room has not been tried. |
| iPhone app | partial | simulator | `mobile/` | Runs in the simulator with practice bets. Not on TestFlight. No real betting. |

## How the agent moves money (as the code reads)

1. The owner signs one setup transaction. It creates the agent's allowance (a Swig wallet on mainnet, or a Sesame Limits vault where that is switched on) and a separate **pocket**.
2. When a rule says bet, the agent key moves the stake from the allowance into the pocket. This is the step the on-chain limit caps.
3. The pocket key signs World's order transaction.
4. The stake is in the pocket from step 2. If step 3 fails, the money stays in the pocket and returns on Withdraw.

So the honest statement is: **the most the agent can move in a day is the daily budget, and only into its own pocket.** The agent's keys are held by Sesame's server, encrypted. The owner's own wallet is never signed for by the agent.

World's swap program refuses any transaction that also calls another program (shown with `onchain/scripts/world-shield.mjs`), which is why the cap sits on the money going in and not inside the bet.

## Known gaps in the agent's execution

These are real and not fixed:

- **No durable idempotency key.** A rule is protected from running twice by its status and a per-server lock. If the server stopped between moving money and marking the rule placed, the next run could move a second stake. The daily budget on chain bounds the damage.
- **No reconciliation after a timeout.** A failed or unclear send marks the rule blocked and leaves the stake in the pocket. It does not look the order up first.
- **Price protection is the venue quote's own limit.** The agent checks the odds, then signs World's order as built. It does not set a tighter limit of its own.
- **Partial fills** are not tracked separately.
- **Editing limits** does not version the rules already waiting.
- **Revoke** exists in the program but not on the Agent page, and `set_limits` can re-enable a revoked agent.
- **Two contract decisions are open:** whether `spend` should refuse while the pocket still holds money, and who holds the mainnet upgrade authority in the long run (today: the deploy wallet `CXNMvjtvEJvavPYZV5YwDZ4m3u9XCqjmT68FdYrR8tK1`).

## Activity and numbers

- The Feed, "People betting now", The crowd and Top all read **World's public trade feed**. They show activity on World's markets from every app. None of it is Sesame usage, and no page claims it is.
- Sesame keeps no count of its own users, orders or volume today. None is reported anywhere.
