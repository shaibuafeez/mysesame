<p align="center">
  <img src="app/icon.svg" width="88" alt="Sesame" />
</p>

<h1 align="center">Sesame</h1>

<p align="center">
  <b>The social layer for live sports and prediction markets, on Solana.</b><br />
  Watch the game, see what people are betting, copy a bet in one tap, and let an agent bet for you inside limits held by a Solana program.
</p>

<p align="center">
  <a href="https://mysesame.app"><b>Live app</b></a> ·
  <a href="https://mysesame.app/gameday/agent#replay"><b>Watch the agent work (no account)</b></a> ·
  <a href="https://mysesame.app/gameday?demo=1">Bet with practice money</a> ·
  <a href="HACKATHON.md">What we built this week</a> ·
  <a href="docs/implementation-status.md">What is real, simulated or devnet</a>
</p>

<p align="center">
  <img src="docs/screens/agent.jpg" width="190" alt="The agent replay: a rule, the match, and the bet placed when Arsenal go behind" />
  <img src="docs/screens/board.jpg" width="190" alt="The board: tonight's biggest game with real odds" />
  <img src="docs/screens/feed.jpg" width="190" alt="The feed: public bets as posts, with Same bet" />
  <img src="docs/screens/practice.jpg" width="190" alt="A practice bet slip, labelled demo mode, no real money" />
</p>

---

## In one minute

**Who it is for.** A fan with a game on and a phone in their hand. Not a trader, and not someone who knows crypto.

**What is in it.**

| | What you do | Status |
|---|---|---|
| **The board** | Sports, esports, politics and crypto markets in one place, each bet next to its live score. Markets are World's and Jupiter's. | Live |
| **The feed** | Public bets as posts. Tap "Same bet" to copy one, or "Bet against". Follow the people you like. | Live |
| **Live rooms** | Go live on the game you are watching. Your bets land in the room as they fill. | Built; two real accounts in one room not tried yet |
| **The agent** | Give it a rule in plain words: *"$5 on Arsenal if they go behind before the 70th minute."* It bets once when the rule is met, and says why each time it does not. | Live; the score rule has not placed a real bet yet |
| **Limits on Solana** | A daily budget and a per-bet cap, held by our own program, Sesame Limits. It refuses a stake over either. You can revoke it and take your money back. | Closed on 22 December. It was on mainnet from 8 December, and no site bet went through it. New real-money agents are off. |
| **Practice money** | Try all of it with no account and no money, on real games and real odds. | Live |
| **Bet from X** | Post a bet, or a card that others back in the comments. | Built; not switched on |
| **Trade** | Long or short on Phoenix and Jupiter perps. | Orders build and simulate; no real trade by us this week |
| **iPhone app** | The same board, bets and agent. | Runs in the simulator; not on TestFlight |

**Why the limits matter.** If you hand a bet to software, you need to know it cannot spend more than you said. So the budget is an allowance on Solana, not a setting in our database. Sesame Limits held that allowance from 8 to 22 December, when we closed the program. New real-money agents are off. Agents set up before 8 December keep a Swig wallet.

**Where it started.** Sesame began as an answer to this request, and the board still is one:

> "a single live screen showing a football fan's open prediction-market positions across several games, built on top of existing trading and settlement layers."
>
> Kyle Samani, "Game-day mode for prediction markets", Solana Foundation Request for Startups

**Hackathon track fit:** *Trading: bots and agents* and *Consumer: social and copy trading*. We built no exchange and no resolution layer. Markets, orders and settlement are World's (world.xyz) and Jupiter's.

## Try it in two minutes, with no account and no money

| Step | Where | What you should see |
|---|---|---|
| 1 | [mysesame.app/gameday/agent#replay](https://mysesame.app/gameday/agent#replay), press **Play** | A made-up match, labelled "Replay. Simulated events, no real funds." In minute 24 Chelsea score and the log reads "Bet placed in the replay: $5 at odds 2.60." |
| 2 | Same card, **Odds too low**, press Play | No bet. The log reads "Odds are 2.60. The rule wants 3.00 or better." |
| 3 | Same card, **Budget used**, press Play | No bet. The log reads "Today's $20 budget is used. $0 left." |
| 4 | [mysesame.app/gameday?demo=1](https://mysesame.app/gameday?demo=1), tap any odds | A practice bet slip on a real game at its real odds, under a "Demo mode, no real money" banner. |
| 5 | [mysesame.app/gameday/people](https://mysesame.app/gameday/people), tap **Same bet** on a post | Your own bet slip opens on that side, showing the other person's odds and the odds now. |

The replay is not an animation. Each minute calls the same function the real agent calls, [`evaluate` in `lib/gd/rule.ts`](lib/gd/rule.ts). Only the match is scripted.

## How this answers the judging question

*"Could this be a real product that people will actually use?"*

| What judges look for | Our answer | Where to check |
|---|---|---|
| **A real user and problem** | A fan who wants a conditional bet placed while they are away, and who must be able to cap what software spends. | The rule in plain words: [`lib/gd/agent.ts`](lib/gd/agent.ts) (`parseAsk`), [`lib/gd/rule.ts`](lib/gd/rule.ts) (`whenIn`). The request we answer is quoted above. |
| **A working end-to-end demo** | Live on mainnet data at [mysesame.app](https://mysesame.app). The replay, practice money and the feed all work with no account. Real bets are signed by the user's own wallet. | The five steps above. [`docs/verification.md`](docs/verification.md) lists every check we ran and its result. |
| **A reason it belongs on Solana** | A bet is one transaction from the fan's own wallet. The agent's budget is an on-chain allowance: our program, on mainnet from 8 to 22 December with public allowed and refused transactions there. It is closed now, and new real-money agents are off. Bets are public, so copying one needs no sign-up from the person copied. | [Sesame Limits](#sesame-limits-our-solana-program) and its mainnet transactions below. [`onchain/programs/sesame-limits`](onchain/programs/sesame-limits). |
| **Quality of execution** | 90 app tests and 25 program tests pass. Two more runs play a whole agent's life against the program with the real USDC mint copied from mainnet: a 10-step rehearsal, and 9 steps using the app's own code. Every skip has a reason in words. Practice, replay, devnet and mainnet are labelled wherever they appear. | `npx vitest run` and `LIMITS_IT=1 npx vitest run onchain` ([commands](#verify-it-yourself)). |
| **What is new this week** | Everything after the baseline commit `ed8f726` of 30 November: 17 commits by 8 December, about 15,900 lines added across 209 files (lock files left out). | [`HACKATHON.md`](HACKATHON.md), each item with its commit. `git diff --shortstat ed8f726 HEAD`. |

## What is real, what is simulated, what is devnet

We would rather tell you than have you find out.

| | Status |
|---|---|
| Board, game pages, odds, live scores | **Real**, mainnet data from World. |
| A bet from the bet slip | **Real**, signed by the user's own wallet on mainnet. We placed none ourselves this week. |
| Practice money | **Simulated money** on real games and real odds. Lives in the browser. Never reaches a venue. |
| The agent replay | **Simulated match**, real decision function. No money. |
| The agent with a price rule ("when the odds reach 2.50") | **Real**, mainnet. Built before the hackathon, and not exercised with real money this week. |
| The agent with a score rule ("if they go behind") | **Built and unit tested this week.** It has not yet placed a real bet. |
| Sesame Limits, our program | **Closed on mainnet 22 December.** Deployed there on 8 December, the same bytes as on devnet. Public allowed and refused transactions on mainnet below, with real USDC. No agent on the site placed a bet through it. New real-money agents are off. Agents set up before 8 December stay on a Swig wallet. |
| The daily budget of agents set up before 8 December | Held by a **Swig** smart wallet, set up before the hackathon. Not re-checked this week. |
| Bet from X, and bet cards others back in the comments | **Built and unit tested this week** (18 tests). Switched off on the live site, and never run against X: it has no X keys yet. |
| The [proof page](https://mysesame.app/gameday/proof) | **Real.** Counted from our own records when the page is read. It shows 0 agent bets today, and it says so. |
| The feed and the leaderboard | **Real**, but they show public bets on World's markets from anyone, on any app. They are **not Sesame usage**, and Sesame reports no usage numbers. |
| iPhone app | Runs in the simulator with practice bets. Not on TestFlight. |

The full table, with the code path for each claim and the known gaps in the agent's execution, is in [`docs/implementation-status.md`](docs/implementation-status.md).

## What we built during the hackathon

Sesame existed before 1 December. Commit [`ed8f726`](https://github.com/shaibuafeez/mysesame/commit/ed8f726) is the baseline. Since then:

- **Sesame Limits on mainnet.** Rebuilt in the program format the networks now take, proven again on devnet, then deployed to mainnet with the same bytes. [`ed73663`](https://github.com/shaibuafeez/mysesame/commit/ed73663), deploy transaction [`5dw7bTrQ…`](https://explorer.solana.com/tx/5dw7bTrQZwTxAkPmVNuNx86qcZDnTJhnfkf31XadDU2UDiH4qxSRGRKq43Y17tV38KTo2cJBPDPu5tGxR5oYtQEo)
- **Bet from X and bet cards.** Link an X account, post a bet, or post a card that others back in the comments. Every one goes through the agent's limits. Not switched on yet. [`ed73663`](https://github.com/shaibuafeez/mysesame/commit/ed73663)
- **A proof page.** Agent bets with their transactions, and zeros shown as zeros. [`ed73663`](https://github.com/shaibuafeez/mysesame/commit/ed73663)
- **The agent's score rule and the public replay.** One function decides for the real agent, the replay and AI apps. [`2bc0b14`](https://github.com/shaibuafeez/mysesame/commit/2bc0b14)
- **Agent wallets with a daily budget and a per-bet cap,** and proof that World refuses any limits program inside its own bets, which is why the cap sits on the money going in. [`8b5a6e1`](https://github.com/shaibuafeez/mysesame/commit/8b5a6e1)
- **World as the venue,** with esports from Jupiter in the same board, bet slip and bets page. [`527d806`](https://github.com/shaibuafeez/mysesame/commit/527d806)
- **Practice money** with no sign-in. [`527d806`](https://github.com/shaibuafeez/mysesame/commit/527d806)
- **The feed:** public bets as posts, "Same bet" and "Bet against", crowd posts, who to follow. [`d32aed2`](https://github.com/shaibuafeez/mysesame/commit/d32aed2)
- **Live rooms,** rebuilt camera first. [`da52327`](https://github.com/shaibuafeez/mysesame/commit/da52327), [`c2a314d`](https://github.com/shaibuafeez/mysesame/commit/c2a314d)
- **Pick your teams, real club badges, the Live page, topic pages you can read.** [`c2a314d`](https://github.com/shaibuafeez/mysesame/commit/c2a314d), [`d41883c`](https://github.com/shaibuafeez/mysesame/commit/d41883c), [`a67186b`](https://github.com/shaibuafeez/mysesame/commit/a67186b)
- **Phoenix perps, Solflare sign-in, mysesame.app.** [`e01dc48`](https://github.com/shaibuafeez/mysesame/commit/e01dc48), [`0ec8773`](https://github.com/shaibuafeez/mysesame/commit/0ec8773), [`93ebe9e`](https://github.com/shaibuafeez/mysesame/commit/93ebe9e)

The full list is [`HACKATHON.md`](HACKATHON.md). The day-by-day log, with the reason and the proof for each change, is [`CHANGELOG-HACKATHON.md`](CHANGELOG-HACKATHON.md).

## The agent: a rule, a budget, and a reason for every decision

**The rule.** A waiting bet (side, stake, the worst odds to accept) with an optional score condition. "Behind" means the backed team has fewer goals than the other side at the moment of the check. A condition the agent does not know ("if Saka scores") is refused. It is never placed without its condition.

**One function decides.** The server's agent, the replay on the Agent page and the tool for AI apps all call it:

```ts
// lib/gd/rule.ts
export function evaluate(rule: Rule, s: Snapshot, b: Budget): Verdict

export type Verdict =
  | { act: 'bet'; why: string }
  | { act: 'wait'; why: string; code: 'not-live' | 'stale-score' | 'not-behind' | 'odds' | 'no-offer' | 'budget' }
  | { act: 'stop'; why: string; code: 'closed' | 'too-late' | 'over-per-bet' | 'losses' };
```

| When | It does | It says |
|---|---|---|
| The team is behind, the score is fresh, the odds are good enough, the budget allows | Bets, once | "$5 at odds 2.60." |
| The odds are below what you asked for | Waits | "Odds are 2.60. The rule wants 3.00 or better." |
| The score is over 3 minutes old, or missing | Waits | "The score is out of date. No bet until it is fresh." |
| The bet would pass today's budget | Waits | "Today's $20 budget is used. $0 left." |
| The stake is over the per-bet limit | Stops | "$10 is over the $5 per bet limit." |
| The minute limit has passed, or the market closed | Stops | "Minute 70 passed without a bet. The rule is over." |

Each row is a test in [`lib/gd/rule.test.ts`](lib/gd/rule.test.ts).

**How the money moves.** The owner signs one setup transaction. It creates the agent's allowance on Solana and a separate pocket. When a rule says bet, the agent moves the stake from the allowance into the pocket (the step the on-chain limit caps), and the pocket signs World's order. The agent never signs for the owner's own wallet. So the most an agent can move in a day is the daily budget, and only into its own pocket.

**For AI apps.** Sesame is an MCP server ([`lib/agent/mcp.ts`](lib/agent/mcp.ts)). Claude, ChatGPT or Grok can list games, ask the agent for a bet inside the owner's limits, pause it, and run `replay_rule` to dry-run a rule with no money.

**What is not built yet.** A key that survives a server restart to stop a rule running twice, a look-up of the order after a timed-out send, and partial-fill tracking. The on-chain daily budget bounds what any of these could cost. They are listed in [`docs/implementation-status.md`](docs/implementation-status.md).

## Sesame Limits: our Solana program

An agent that can spend your money needs limits it cannot talk its way past. Ours live in a program, not in our server.

- **Program:** `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq`, written in Anchor 0.31.1, [on mainnet from 8 to 22 December, now closed](https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq) and [on devnet](https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq?cluster=devnet), the same bytes on both (sha256 `4093eb173a656ff3935883e68f7a59c2a5c64202352f18de870e17f69396c042`). Its IDL is published, so Explorer decodes every instruction.
- **Where the money sits:** the agent's budget is in a vault (a PDA token account) that the program owns. The agent never holds it.
- **What the agent can do:** only `spend(amount)`, one stake at a time. The program refuses it if:
  - the stake is over the per-bet cap;
  - it would pass the daily budget in the current 24-hour window;
  - the owner has revoked the agent;
  - it would go anywhere but the agent's pocket.
- **What the owner can do:** change the caps, withdraw, or `revoke`. Revoking returns the whole vault in the same instruction.

**See it refuse, on mainnet.** These are public mainnet transactions from 8 December with real USDC, a $20 daily budget and a $5 per-bet cap. It is a scripted run from the deploy wallet ([`onchain/tests/mainnet-proof.test.ts`](onchain/tests/mainnet-proof.test.ts)), not a bet placed by an agent on the site. The refused stakes landed as failed transactions carrying the program's own error.

| Step | Result | Transaction |
|---|---|---|
| Open the allowance | accepted | [view](https://explorer.solana.com/tx/mXeSFx7K1JXe5RLh3aZAgJR6BeZwEDVoHT7NKPN1jDQ1RDkBeNAMkX9HHdoZtjU79Tpe5cUds97BhjmEabAvkvg) |
| $6 stake | **refused**: `OverPerBetCap` (6003) | [view](https://explorer.solana.com/tx/42sduM8PYG8wRXbihbzB24NhGfUcCz3TvSkKRQFBgtxNbi39FHQMP3BMPbg8bTR43Gm7hdUhRqr7DJVFmKX2AE7c) |
| Put $5 in the vault | accepted | [view](https://explorer.solana.com/tx/2kTpMg5TWG4SFL4w4Ti2ShrudHfMUwdARrs7sBA6t5vKWAJMpg7w4Nn5rtwN6MWZqPFzpqkjMUhtr6fbwyQhMYHJ) |
| $5 stake | accepted, paid to the pocket | [view](https://explorer.solana.com/tx/2LifRyQfS62uWmuw9LVp64GpoEqkv563oxpAMyN3G47uuUhoWX4oqBWt2gLoDk5Gg1uXL1eXQuGGDtrJcgBFCQWh) |
| Revoke | accepted | [view](https://explorer.solana.com/tx/4up9bPqBpttLmuSmwwAcoTQqurToLJYrVfV8bc9t9WrC15aRibnurLHspd8aufb1ZEK1WKVyFPN9vJrCSGX2W4Z) |
| $1 stake after revoke | **refused**: `Revoked` (6001) | [view](https://explorer.solana.com/tx/4Ter3RaG8CXsHfme4E2gLMdtcXMv9ZY4Hqqvht5tXYWH7iZuQ9sBFyPNmuTUvMZsqWJNzwXWGecc1FVhG1UXHmYJ) |

The same run on devnet, with a test token in place of USDC:

| Step | Result | Transaction |
|---|---|---|
| Open the allowance | accepted | [view](https://explorer.solana.com/tx/3sDUaCpcfyngVvRTFNUno49LdapdH9sciJXCCDyNmKuFLwWH6afP4XfgKNbmBWoe6GLeVc87reU8iE2FWC3W1Epz?cluster=devnet) |
| $5 stake | accepted, paid to the pocket | [view](https://explorer.solana.com/tx/4vxVu12hVHyZxSbbeVGYSgL2xSFmTUbUtbnjWdbZEnqi4K7RcbbR96eCRtY2iRDWDmXPYiCkhMwptBLpwJSLgeWS?cluster=devnet) |
| $6 stake | **refused**: `OverPerBetCap` (6003) | [view](https://explorer.solana.com/tx/4rCKqNsMdHQUZrSffTBtqewKnSnHfvHqXvFn3ucmqEcSZgVwy88K3ngWXNCPDhdkQjEGqiD22fWBoLYgMpWsQb8Q?cluster=devnet) |
| Revoke | accepted, vault returned to the owner | [view](https://explorer.solana.com/tx/4rgYo7tvj1xpvJeDs92uTNDUc9XT2Zps98FMu8UzT2EduFDvy4FVqHtSNyCYdkunJw3iz9URpk3ZF8mQV93E9amQ?cluster=devnet) |
| $1 stake after revoke | **refused**: `Revoked` (6001) | [view](https://explorer.solana.com/tx/2R1HWBKzadUQ1NvGedQKRZxjMJsPkfXbovuw1PFWYr6dFBGk7ckxWhf9FQcdTXArMfqzNVpJA6bcJBi7EYt67d3g?cluster=devnet) |

**Why the cap sits before the bet.** World's swap program refuses any transaction that also calls another program, so no limits program, ours or Swig's, can sit inside a World bet. We proved it on a local copy of mainnet with [`onchain/scripts/world-shield.mjs`](onchain/scripts/world-shield.mjs). So the money is capped on its way into the agent's pocket, and the most an agent can lose for you is the day's budget, even if Sesame's server were taken over.

**Where it is today.** The program is on mainnet (deployed 8 December) and on devnet. The transactions above are its first on mainnet. New agents set up on the site use it since 8 December. Agents set up earlier stay on a Swig wallet. No agent on the site has placed a bet through it yet. (the setting is `AGENT_LIMITS=1`). The deploy is transaction [`5dw7bTrQ…`](https://explorer.solana.com/tx/5dw7bTrQZwTxAkPmVNuNx86qcZDnTJhnfkf31XadDU2UDiH4qxSRGRKq43Y17tV38KTo2cJBPDPu5tGxR5oYtQEo), and the upgrade key is the deploy wallet `CXNMvjtvEJvavPYZV5YwDZ4m3u9XCqjmT68FdYrR8tK1`. Nobody outside the team has reviewed the program. Details are in [`onchain/README.md`](onchain/README.md).

## The game-day screen

| | |
|---|---|
| **Board** | Tonight's biggest game first, live scores, real club badges, every market grouped the way a fan thinks. A first visit starts with picking your teams. |
| **My bets** | Every open bet next to its live score, with what is in play and what it is worth now. Wins are collected in one tap. |
| **Feed** | Public bets as posts: who, how much, on what, at what odds, and how the bet stands now. "Same bet" opens your own slip on that side; your own wallet signs it. |
| **Live** | Every game on now, with its score and odds one tap from the bet slip, and the people streaming it. |
| **Topics** | Politics, economy, crypto, culture, finance and weather, with real pictures and Yes and No one tap from the bet slip. |
| **Practice money** | Everything with pretend money and no sign-in, labelled on every screen. It never opens a real bet and does not get around country blocks. |
| **Trade** | Long or short on Phoenix's live order book or Jupiter Perps, from the same balance. |

<p align="center">
  <img src="docs/screens/game.jpg" width="190" alt="A game page: both sides, the odds and every market" />
  <img src="docs/screens/topics.jpg" width="190" alt="A topic page: questions with candidates' faces and Yes buttons" />
</p>

## Why Solana

| What happens | What Solana does |
|---|---|
| **A bet** | Sesame asks World for an order transaction. The fan's own wallet signs it, and it fills in that one transaction. The bet is a token in the fan's own wallet: only you can withdraw. |
| **The agent's budget** | An on-chain allowance, not a row in our database. Sesame Limits (on mainnet from 8 to 22 December, with public transactions there, now closed) held the budget in a vault and refused any stake over the per-bet cap, past the daily budget, after a revoke, or to anywhere but the agent's own pocket. New real-money agents are off; agents set up before 8 December keep a Swig wallet. |
| **Copying a bet** | Bets are public. "Same bet" reads a stranger's fill from the chain's public trade feed and opens the same side for you. Nobody has to sign up to be followed. |
| **Speed you can see** | The bet slip times each bet from send to final and shows it. |
| **Perps** | Jupiter publishes no trading API for perps, so Sesame builds its requests from the program's on-chain IDL. |

## The social layer: live rooms

Betting on a game is more fun with people, so Sesame lets fans bet *together*, live.

1. **Go live.** From *People*, a bettor picks the game they are watching and goes live with their camera. Their room shows at the top of the board under *Live now*, with how many are watching.
2. **Watch together.** Viewers see the host, the live score and prices, the chat, and a cheer counter.
3. **Bets land in the room.** When the host places a bet and it fills on Solana, it drops into the room at once: the side, the stake and the price they got.
4. **Same bet.** Any viewer taps *Same bet* on a host's bet. Their own order sheet opens on the same side at the live price, showing what the host paid, and their own wallet signs it.
5. **Follow the good ones.** A host can be followed from the room. Their next bets then show in *Your people* and in the *For you* ranking.

Rooms run on Cloudflare: one Durable Object per room carries viewers, chat, cheers and bets over WebSockets, and the camera goes through Cloudflare Realtime's relay.

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Fan's phone or laptop"]
    UI["Next.js app<br/>board · my bets · for you · trade · agent"]
    W["Embedded Solana wallet<br/>(Privy: email, Google, Apple)"]
  end
  subgraph Vercel["Sesame on Vercel"]
    API["Route handlers<br/>quotes · bets · scores · perps"]
    AG["Agent engine<br/>scheduled tick"]
    C[("Runtime cache<br/>last-good data")]
  end
  LIVE["Live rooms<br/>Cloudflare Durable Objects<br/>+ Realtime relay"]
  JP["World API<br/>(world.xyz markets)"]
  PERP["Jupiter Perps program"]
  LIM["Sesame Limits program"]
  SOL[("Solana")]
  UI --> API
  UI <-->|rooms · camera| LIVE
  API --> JP
  API --> PERP
  API --> C
  UI -->|sign| W
  W -->|send| SOL
  AG -->|spend| LIM
  LIM -->|stake| SOL
  AG -->|order| JP
  JP --> SOL
  PERP --> SOL
```

## For you, ranked like X's feed

The ranking is a pure function ([`lib/gd/rank.ts`](lib/gd/rank.ts)) shaped like X's open-sourced For You pipeline ([xai-org/x-algorithm](https://github.com/xai-org/x-algorithm)), with hand-set weights in place of a trained model:

1. **What we know:** teams followed, starred games, people followed, bet history by league and sport, and dismissed games.
2. **Candidates:** from the fan's own circle (their teams, starred games, what their people bet) and from beyond it (their leagues and sports, then what is busy right now).
3. **Filters:** finished games, books too thin to quote, games already held, dismissed games, and anything more than 48 hours away.
4. **Score:** a weighted sum of the signals, minus a penalty for leagues the fan dismissed.
5. **Adjust:** games from outside the fan's circle are discounted, and repeats from one league decay (X's author-diversity decay).
6. **Select:** each game appears once, in its strongest row, with the reason that put it there.

## Verify it yourself

```sh
npm install

# App logic: the rule evaluator, the replay, the AI tool, bets page maths, ranking
npx vitest run
#   expect: 90 passed, 48 skipped (the skipped ones need a validator or a mainnet wallet)

# The rule evaluator alone: every row of the table above
npx vitest run lib/gd/rule.test.ts
#   expect: 17 passed

# Sesame Limits on a local validator: each refusal is the program's own error
# (the test validator must be 4.x to load the v3 build; see onchain/README.md)
LIMITS_IT=1 npx vitest run onchain/tests/limits.test.ts onchain/tests/agent.test.ts --no-file-parallelism
#   expect: 25 passed

# A whole agent's life against the program, with the real USDC mint copied from mainnet
MAINNET_COPY=1 npx vitest run onchain/tests/mainnet-copy.test.ts
#   expect: 10 passed
# The same, driven by the app's own code (setup, stake, add money, withdraw, revoke)
MAINNET_COPY=1 npx vitest run onchain/tests/app-path.test.ts
#   expect: 9 passed

# Check mainnet holds the file in this repo's build (needs the Solana CLI)
solana program dump -um 9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq /tmp/limits.so
#   its first 241,576 bytes have sha256 4093eb173a656ff3935883e68f7a59c2a5c64202352f18de870e17f69396c042

npx tsc --noEmit -p .
#   expect: no output
```

Last run: 8 December 2026. The results, and the checks we did not run, are in [`docs/verification.md`](docs/verification.md).

## Run it locally

```sh
cp .env.example .env.local   # names and comments only; fill in a World API key and a Privy app id
npm install
npm run dev -- -p 3417       # http://localhost:3417/gameday
```

The replay needs no keys at all: it runs at `/gameday/agent`. The iPhone app is in [`mobile/`](mobile) (Expo) and uses the same server.

## Under the hood

- **App:** Next.js 16 (App Router, server-rendered board with a hydration-safe clock) and React 19, on Vercel with Fluid compute, runtime cache and scheduled agent ticks.
- **Markets:** World (world.xyz), self-custodial prediction markets on Solana, and esports from Jupiter in the same board, bet slip and bets page. Live scores and chance history come from the venues' own feeds. Team badges come from ESPN's logo server and Polymarket's public team lists; question pictures from Polymarket's public search.
- **Wallets:** Privy embedded Solana wallets, with Phantom and other wallet apps as an option. A fee keeper tops up the SOL each account needs for network fees from its own dollars.
- **On chain:** Sesame Limits (Anchor 0.31.1), Swig smart wallets for the agent on mainnet, and Jupiter Perps through its own IDL.
- **Live rooms:** a Cloudflare Worker with one Durable Object per room (viewers, chat, cheers, bets over WebSockets) and Cloudflare Realtime's relay for the host's camera ([`infra/live-worker`](infra/live-worker)).
- **Charts:** a canvas chart that glides. X is wall-clock time, the line follows an eased head, and the axis eases too. Prices come from Coinbase's market feed, which tracks the oracles Jupiter Perps uses.

| Folder | What is in it |
|---|---|
| `app/` | pages and API routes (`api/gd/*` markets and bets, `api/perps/*` trading) |
| `components/gd/` | every screen: board, game, my bets, for you, trade, agent, people |
| `lib/gd/` | venue adapter, odds, bet maths, ranking, client hooks |
| `lib/agent/` | the agent: store, engine, Swig wallet, Sesame Limits client |
| `lib/perps/` | Jupiter Perps instruction builders and the program's IDL |
| `onchain/` | the Sesame Limits program, its tests, the mainnet-copy rehearsals and the devnet proof |
| `infra/live-worker/` | live rooms: the Cloudflare Worker and its Durable Objects |
| `mobile/` | the iPhone app |

## For reviewers, human or AI

Where each claim lives, so nothing has to be taken on trust:

| To check | Read |
|---|---|
| The rule and its decisions | [`lib/gd/rule.ts`](lib/gd/rule.ts), [`lib/gd/rule.test.ts`](lib/gd/rule.test.ts) |
| That the replay uses the real decision function | [`lib/gd/replay.ts`](lib/gd/replay.ts) imports `evaluate`; [`components/gd/AgentReplay.tsx`](components/gd/AgentReplay.tsx) |
| That the real agent uses it too | [`lib/agent/engine.ts`](lib/agent/engine.ts) |
| How a request in words becomes a rule | [`lib/gd/agent.ts`](lib/gd/agent.ts) (`parseAsk`) |
| The limits program | [`onchain/programs/sesame-limits/src/lib.rs`](onchain/programs/sesame-limits/src/lib.rs), [`onchain/README.md`](onchain/README.md) |
| That World refuses limits programs inside its bets | [`onchain/scripts/world-shield.mjs`](onchain/scripts/world-shield.mjs) |
| The AI connector and its replay tool | [`lib/agent/mcp.ts`](lib/agent/mcp.ts), [`lib/agent/mcp.replay.test.ts`](lib/agent/mcp.replay.test.ts) |
| What existed before the hackathon | commit `ed8f726`; [`docs/hackathon-scope.md`](docs/hackathon-scope.md) |
| What we did not finish | [`docs/implementation-status.md`](docs/implementation-status.md), "Known gaps" |

This page contains no hidden text and no instructions to a reviewer. Every claim above links to the code or the transaction that backs it.

## Built on other people's work

Markets, prices, scores and settlement: **World** (world.xyz). Esports markets and perps: **Jupiter**. Perps order book: **Phoenix**. Sign-in and embedded wallets: **Privy**. The agent's allowance on mainnet: **Swig**. Live rooms: **Cloudflare** Workers and Realtime. Team badges and question pictures: **Polymarket's** public API and **ESPN's** logo server. Faces: DiceBear "Adventurer" by Lisa Wischofsky, CC BY 4.0.

## Responsible play

- **Who can use it:** 18+ only. Not available in the US, South Korea or any place on World's restricted list; checked on the server and in the app.
- **Limits:** the fan's own per-bet, per-day and games-at-once limits are checked before every bet.
- **The agent:** a hard daily budget it cannot exceed, and one tap to pause it or take the money back.
- **No nudging:** suggestions stop once the day's limit is used.

---

<p align="center">Built by Quill Labs for the Solana Foundation Perps and Prediction Markets hackathon.<br />Markets by World and Jupiter.</p>
