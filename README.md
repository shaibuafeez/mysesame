<p align="center">
  <img src="app/icon.svg" width="88" alt="Sesame" />
</p>

<h1 align="center">Sesame</h1>

<p align="center">
  <b>Game-day prediction markets on Solana, for fans who have never touched crypto.</b><br />
  Bet on the game you are watching, see every bet next to its live score, watch it live with the people you follow and copy their bets the second they land, and let an agent bet for you inside a daily budget and a per-bet cap you set.
</p>

<p align="center">
  <a href="https://mysesame.app"><b>Open the live app</b></a> ·
  <a href="https://mysesame.app/gameday?demo=1">Try it with practice money</a> ·
  <a href="HACKATHON.md">What we built this week</a> ·
  <a href="https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq?cluster=devnet">Our limits program (devnet)</a> ·
  <a href="#verify-it-yourself">Verify it yourself</a>
</p>

<p align="center">
  <img src="docs/screens/board.jpg" width="200" alt="The board: the biggest live game, with real odds" />
  <img src="docs/screens/game.jpg" width="200" alt="A live game: score, chances and every market" />
  <img src="docs/screens/foryou.jpg" width="200" alt="For you: games ranked for this fan, with the reason" />
  <img src="docs/screens/trade.jpg" width="200" alt="Trade: long or short SOL on Jupiter Perps" />
</p>

---

## The request

> "a single live screen showing a football fan's open prediction-market positions across several games, built on top of existing trading and settlement layers."
>
> Kyle Samani, "Game-day mode for prediction markets", Solana Foundation Request for Startups

Sesame is that screen. It builds no exchange and no resolution layer: markets, orders and settlement are World's (world.xyz) on Solana, with esports from Jupiter. The work goes into the live experience:

- **Track positions across live games.** *My bets* puts every open bet next to its live score. On top sit four numbers: what is in play, what it is worth now, what it pays if every bet wins, and the game that swings your bets most right now.
- **Discover markets related to a fan's interests.** *For you* ranks games by the teams you follow, what the people you follow are betting, and what you actually bet on. Each game carries the one line that explains why it is there.

## Who it is for

A fan with a game on TV and a phone in their hand, not a trader.

- **Sign in:** with email, Google or Apple. A Solana wallet is created for them by Privy; they never see a seed phrase.
- **Money:** a dollar balance, topped up by card, Apple Pay or crypto. Every price reads as a chance: 62¢ pays $1 if right.
- **Plain words:** *bet*, *cash out*, *collect*, *ends at*. Never *contract*, *claim*, *liquidation* or *Solscan*.
- **Limits:** the fan sets their own, every bet is checked against them, and suggestions stop once the day's limit is used.

## What it does

| | |
|---|---|
| **Live board** | The biggest live games on real photographs of their sport, live scores, real club badges, and every market grouped the way a fan thinks: winner, spread, total, both teams to score, maps. A first visit starts with picking your teams. |
| **Live** | Every game being played now as a card with its score and odds, one tap from the bet slip, and the people streaming it. |
| **Live rooms** | A bettor goes live on a game with their camera. Viewers watch, chat and cheer, see each of the host's bets land the moment it fills, and copy it with one tap ([how](#the-social-layer-live-rooms)). |
| **Watch the game** | Esports broadcasts play in the page, with the odds over the video and the order sheet beside it. |
| **My bets** | Every position next to its live score, with what is in play, worth now, if every bet wins, and the biggest swing now. Wins are collected in one tap. |
| **For you** | Rows for *your teams*, *your people* and *because you bet*, ranked like X's open-sourced For You feed ([how](#for-you-ranked-like-xs-feed)). |
| **People** | Follow bettors, see their open bets live, and copy one with *Same bet*. Any wallet's bets can be opened read-only. |
| **Agent** | "Back Arsenal if they go a goal behind." It bets for you while you watch, work or sleep, inside a daily budget and a per-bet cap ([how the limits work](#sesame-limits-our-solana-program)). |
| **Topics** | Politics, economy, crypto, culture, finance and weather questions, with real pictures, candidates' faces and company logos, plain answers, and Yes and No one tap from the bet slip. |
| **Practice money** | Everything with pretend money and no sign-in: live games, real scores and real prices, pretend bets kept apart from real ones, and a banner on every screen while it is on. It never opens a real bet and does not get around country blocks. |
| **Trade** | Long or short SOL, BTC and ETH from the same balance on Phoenix (its live order book, the default) or Jupiter Perps, with a live gliding chart and a boost from 2× to 20×. |

<p align="center">
  <img src="docs/screens/book.jpg" width="200" alt="My bets: every bet next to its live score" />
  <img src="docs/screens/agent.jpg" width="200" alt="The agent, with its limits program on Solana" />
</p>

## The social layer: live rooms

Betting on a game is more fun with people, so Sesame lets fans bet *together*, live.

1. **Go live.** From *People*, a bettor picks the game they are watching and goes live with their camera. Their room shows at the top of the board under *Live now*, with how many are watching.
2. **Watch together.** Viewers see the host, the live score and prices, the chat, and a cheer counter.
3. **Bets land in the room.** When the host places a bet and it fills on Solana, it drops into the room at once: the side, the stake and the price they got.
4. **Same bet.** Any viewer taps *Same bet* on a host's bet. Their own order sheet opens on the same side at the live price, showing what the host paid, and their own wallet signs it.
5. **Follow the good ones.** A host can be followed from the room. Their next bets then show in *Your people* and in the *For you* ranking.

Rooms run on Cloudflare: one Durable Object per room carries viewers, chat, cheers and bets over WebSockets, and the camera goes through Cloudflare Realtime's relay.

## Built on Solana

Solana is not a badge here: it carries every dollar and every limit.

| What happens | What Solana does |
|---|---|
| **A bet** | Sesame asks World (world.xyz) for an order transaction. The fan's own wallet signs it, World's Lander sends it, and it fills in that one transaction. The bet is a YES or NO token in the fan's own wallet. |
| **Cash out and wins** | Selling back early is a signed Solana transaction with a receipt link. Wins are paid to the fan's wallet by themselves, in CASH, World's dollar. |
| **Speed you can see** | The order sheet times each bet from send to final on Solana and shows it, for example "Final on Solana in 1.2 s", measured on that order. |
| **Money** | Dollars are USDC in the fan's own embedded wallet. Card and Apple Pay top-ups arrive as USDC, and Ethereum and Base deposits are bridged in. |
| **Public bets** | *People*, the live bets ticker and any read-only view of someone's bets come from World's public trade feed and on-chain positions, not from our database. |
| **Copying a bet live** | A host's bet is announced in the room only once it has been sent and filled, with its transaction. *Same bet* opens the same market side for the viewer, and their own wallet signs it: Sesame never bets for them. |
| **The agent's limits** | On mainnet today, the agent's daily allowance sits in a Swig smart wallet. **Sesame Limits**, our own Anchor program, runs on devnet: it holds the agent's budget in a vault and refuses any stake over the per-bet cap, past the daily budget, after a revoke, or to anywhere but the agent's own pocket. |
| **Perps** | Jupiter publishes no trading API for perps, so Sesame builds `createIncreasePositionMarketRequest` and `createDecreasePositionMarketRequest` from the program's on-chain IDL. Every derived address was checked against real mainnet requests. |

## Sesame Limits: our Solana program

An agent that can spend your money needs limits it cannot talk its way past. Ours live in a program, not in our server.

- **Program:** `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq`, written in Anchor 0.31.1, [live on devnet](https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq?cluster=devnet). Its IDL is published, so Explorer decodes every instruction.
- **Where the money sits:** the agent's budget is in a vault (a PDA token account) that the program owns. The agent never holds it.
- **What the agent can do:** only `spend(amount)`, one stake at a time. The program refuses it if:
  - the stake is over the per-bet cap;
  - it would pass the daily budget in the current 24-hour window;
  - the owner has revoked the agent;
  - it would go anywhere but the agent's pocket.
- **What the owner can do:** change the caps, withdraw, or `revoke`. Revoking returns the whole vault in the same instruction.

**See it refuse, on chain.** These are public devnet transactions with a $20 daily budget and a $5 per-bet cap, using a test token in place of USDC. The refused stakes landed as failed transactions carrying the program's own error.

| Step | Result | Transaction |
|---|---|---|
| Open the allowance | accepted | [view](https://explorer.solana.com/tx/27r8e4vjNHRBJTk1gpXe864cX1uy2VAAhfkRtsHTKKn9ASfsfLpz9YR5StHp4VkqtN9i2D55CyN6NXHZbuu3cRt3?cluster=devnet) |
| $5 stake | accepted, paid to the pocket | [view](https://explorer.solana.com/tx/5VGJdQ9PVBfpzt9MBvFN957RrwqTAMBjHThCAGTt7GfyVWSo9QdFKJx5egvE9JqjvaCHnZpK7i69SxX8PddPUt8s?cluster=devnet) |
| $6 stake | **refused**: `OverPerBetCap` (6003) | [view](https://explorer.solana.com/tx/4CfCLfxCWpyQ1UzVkhikPYNMiU4TbSazrDqcuGoxxHYPiLgVCHLDHVHfNcZgyD6L4v6yLbU9TapoCQxX8tzNvBmi?cluster=devnet) |
| Revoke | accepted, vault returned to the owner | [view](https://explorer.solana.com/tx/HJBdJVCNkREnkoc5z3ftreTXBNWq6NfgLTtykJTrw1cemMNNQSa2bajuCGAiNqSYm6qxJwje4VVtBjbi5FmgUhH?cluster=devnet) |
| $1 stake after revoke | **refused**: `Revoked` (6001) | [view](https://explorer.solana.com/tx/5dffBzSa4zYQhvCpYKBvNrcM91LdiT2kvCrnD6Ax35kWexwUzXF4N8mUWq1vXug9Ba9MjdAfoyvWbCn3YPWWBn1x?cluster=devnet) |

**Why the cap sits before the bet.** World's swap program refuses any transaction that also calls another program, so no limits program, ours or Swig's, can sit inside a World bet. We proved it on a local copy of mainnet with [`onchain/scripts/world-shield.mjs`](onchain/scripts/world-shield.mjs). So the money is capped on its way into the agent's pocket, and the most an agent can lose for you is the day's budget, even if Sesame's server were taken over.

**Where it is today.** The program runs on devnet. On mainnet, the agent's daily allowance is enforced today by Swig's smart-wallet program. New agents switch to Sesame Limits with one setting (`AGENT_LIMITS=1`) once it is deployed to mainnet. Details are in [`onchain/README.md`](onchain/README.md).

## For you, ranked like X's feed

The ranking is a pure function ([`lib/gd/rank.ts`](lib/gd/rank.ts)) shaped like X's open-sourced For You pipeline ([xai-org/x-algorithm](https://github.com/xai-org/x-algorithm)), with hand-set weights in place of a trained model:

1. **What we know:** teams followed, starred games, people followed, bet history by league and sport, and dismissed games.
2. **Candidates:** from the fan's own circle (their teams, starred games, what their people bet) and from beyond it (their leagues and sports, then what is busy right now).
3. **Filters:** finished games, books too thin to quote, games already held, dismissed games, and anything more than 48 hours away.
4. **Score:** a weighted sum of the signals, minus a penalty for leagues the fan dismissed.
5. **Adjust:** games from outside the fan's circle are discounted, and repeats from one league decay (X's author-diversity decay).
6. **Select:** each game appears once, in its strongest row, with the reason that put it there.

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

## Try the agent without an account

Open the [Agent page](https://mysesame.app/gameday/agent) and press Play on **Watch a rule work**. It is a replay: a made-up match with no money, labelled as simulated. Every minute runs the same rule check the real agent runs ([`lib/gd/rule.ts`](lib/gd/rule.ts)), so you see when it bets, when it skips, and why. AI apps connected to an agent can run the same replay with the `replay_rule` tool.

What is real, what is simulated and what is devnet only is laid out in [`docs/implementation-status.md`](docs/implementation-status.md). The checks we ran are in [`docs/verification.md`](docs/verification.md).

## Verify it yourself

```sh
npm install

# App logic: bet scenarios, ticket rules, For-you ranking
npx vitest run lib

# Sesame Limits on a local validator: 9 tests, each refusal is the program's own error
cd onchain && anchor build && cd ..
LIMITS_IT=1 npx vitest run onchain

# Jupiter Perps requests simulated on mainnet (nothing is signed or sent)
PERPS_SIM=1 PERPS_OWNER=<any wallet with SOL> npx vitest run lib/perps

# Re-derive Jupiter Perps addresses from real mainnet requests
node scripts/perps-verify.mjs
```

## Run it locally

```sh
cp .env.example .env.local   # Privy app id, World API key (server only), Solana RPC
npm install
npm run dev -- -p 3417       # http://localhost:3417/gameday
```

The iPhone app lives in [`mobile/`](mobile) (Expo). It shares the same server and the same rules.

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
| `onchain/` | the Sesame Limits program, its tests and the devnet proof |
| `infra/live-worker/` | live rooms: the Cloudflare Worker and its Durable Objects |
| `mobile/` | the iPhone app |

## Responsible play

- **Who can use it:** 18+ only. Not available in the US, South Korea or any place on World's restricted list; checked on the server and in the app.
- **Limits:** the fan's own per-bet, per-day and games-at-once limits are checked before every bet.
- **The agent:** a hard daily budget it cannot exceed, and one tap to pause it or take the money back.
- **No nudging:** suggestions stop once the day's limit is used.

---

<p align="center">Built by Quill Labs for the Solana Foundation Perps and Prediction Markets hackathon.<br />Markets by World.</p>
