# What we built this week

Sesame existed before the hackathon. Commit [`ed8f726`](https://github.com/shaibuafeez/mysesame/commit/ed8f726) is the baseline as of 30 November 2026. Everything below was built from 1 December, and each item links to its commit. The day-by-day log, with the reasons and proof for each change, is in [`CHANGELOG-HACKATHON.md`](CHANGELOG-HACKATHON.md).

Live app: [mysesame.app](https://mysesame.app) · Try it with practice money, no sign-in: [mysesame.app/gameday?demo=1](https://mysesame.app/gameday?demo=1)

## The request we answer

> "a single live screen showing a football fan's open prediction-market positions across several games, built on top of existing trading and settlement layers."
>
> Kyle Samani, "Game-day mode for prediction markets", Solana Foundation Request for Startups

We built no exchange and no resolution layer. Markets, orders and settlement are World's (world.xyz), on Solana. This week went into the live screen around them.

## New this week

### The agent follows a rule you can watch
- **The score rule.** "Back Arsenal if they go a goal behind" now works, with an optional minute limit and minimum odds (football). Before this week the agent only knew "bet when the odds reach X", and dropped the condition. One function decides, `lib/gd/rule.ts`, with a test for each outcome. A condition the agent does not know is refused. [`2bc0b14`](https://github.com/shaibuafeez/mysesame/commit/2bc0b14)
- **A public replay.** On the Agent page, with no sign-in: a made-up match, labelled as simulated, run by the same function. It shows a bet, a skip for low odds and a skip for a used budget, each with its reason. [`2bc0b14`](https://github.com/shaibuafeez/mysesame/commit/2bc0b14)
- **The replay for AI apps.** A `replay_rule` tool on the connector for Claude, ChatGPT and Grok. It places and saves nothing. [`2bc0b14`](https://github.com/shaibuafeez/mysesame/commit/2bc0b14)
- **Not yet done:** no real score-triggered bet has been placed.

### Markets and prices
- **World is the venue.** Every sports market, order and payout now runs on World's markets on Solana. The fan's own wallet signs each bet. Esports come from Jupiter in the same board, bet slip and bets page. [`527d806`](https://github.com/shaibuafeez/mysesame/commit/527d806)
- **One price everywhere.** Prices read as sportsbook odds (2.37) on the board, the game page, the rows and the bet slip. Every place shows the same number. The confirm step shows World's real quote before anything is signed: what you pay, the fee, the lowest odds you accept, and what it returns. [`527d806`](https://github.com/shaibuafeez/mysesame/commit/527d806), [`a67186b`](https://github.com/shaibuafeez/mysesame/commit/a67186b)
- **Bitcoin up or down.** A live card for World's 5 minute, 15 minute and 1 hour rounds, with the price to beat and the last results. [`527d806`](https://github.com/shaibuafeez/mysesame/commit/527d806)
- **Topic pages you can read.** Politics, economy, crypto, culture, finance and weather questions get real pictures, candidates' faces and company logos, plain answers ("Up 0.25%", not "25 bps increase"), and Yes and No one tap from the bet slip. [`a67186b`](https://github.com/shaibuafeez/mysesame/commit/a67186b)

### The live screen
- **Pick your teams on the first visit.** A sheet of the week's teams with real club badges. Your teams then lead the For you feed. [`c2a314d`](https://github.com/shaibuafeez/mysesame/commit/c2a314d), [`d41883c`](https://github.com/shaibuafeez/mysesame/commit/d41883c)
- **Real team badges.** World sends placeholder pictures, so badges come from ESPN's logo server and Polymarket's public team lists, matched by name. [`d41883c`](https://github.com/shaibuafeez/mysesame/commit/d41883c)
- **Live, rebuilt.** Every game being played now is a card with its score and odds. A tap on the odds opens the bet slip on that side, and "Watch together" opens the game's room. [`a67186b`](https://github.com/shaibuafeez/mysesame/commit/a67186b)
- **A calmer board.** Board, Live, My bets and People, with Trade and the agent under More. The intro card is gone, and the biggest game leads. [`a67186b`](https://github.com/shaibuafeez/mysesame/commit/a67186b)

### Other people's bets, one tap from yours
- **The feed.** Public bets on World's markets as posts: who, how much, on what, the odds they got and how the bet stands now. "Same bet" opens your own slip on that side, and "Bet against" the other side. When three people back one side inside half an hour, one post says so. The page says plainly that these are public bets from any app, not Sesame's own users. [`d32aed2`](https://github.com/shaibuafeez/mysesame/commit/d32aed2)
- **Open perps positions** of the people you follow, with "Same trade", read from Phoenix on chain. [`d32aed2`](https://github.com/shaibuafeez/mysesame/commit/d32aed2)
- **First-minute fixes** from a side-by-side with World: the leaderboard ranks by volume and keeps people with no settled bet off the podium, a sports game leads the board, football games say how they settle, and the confirm step shows the odds you really get. [`d32aed2`](https://github.com/shaibuafeez/mysesame/commit/d32aed2)

### Watching together
- **A room for every game.** A swipe feed of live games, and a room per game. [`da52327`](https://github.com/shaibuafeez/mysesame/commit/da52327)
- **Going live, camera first.** A bettor goes live on a game with their camera. Viewers watch and chat, and see the host's bets land the moment they fill. "Same bet" opens the viewer's own slip on the same side, and their own wallet signs it. [`c2a314d`](https://github.com/shaibuafeez/mysesame/commit/c2a314d), [`f1812a6`](https://github.com/shaibuafeez/mysesame/commit/f1812a6)
- **Only real people go live (built, switched off).** World ID verification before going live, with a human badge. [`ebe6489`](https://github.com/shaibuafeez/mysesame/commit/ebe6489)

### No money needed to look
- **Practice money.** One tap from the bet slip or the home page, no sign-in. It uses live games, real scores and real prices, with pretend bets kept apart from real ones. It is labelled on every screen while it is on. It never opens a real bet, and it does not get around country blocks. [`527d806`](https://github.com/shaibuafeez/mysesame/commit/527d806), [`a67186b`](https://github.com/shaibuafeez/mysesame/commit/a67186b)

### The agent's limits
- **Agent wallets with a daily budget and a per-bet cap.** A second, stronger Sesame Limits design: the agent bets from a wallet owned by the program, and every bet is measured against the caps. 16 new tests cover the caps and eight attacks. [`8b5a6e1`](https://github.com/shaibuafeez/mysesame/commit/8b5a6e1)
- **Proof that World refuses limits programs inside its bets.** `onchain/scripts/world-shield.mjs` rebuilds a real World bet on a local copy of mainnet. World refuses any transaction that also calls another program, ours or Swig's. So the deployed design caps the money before it reaches the agent's pocket. [`8b5a6e1`](https://github.com/shaibuafeez/mysesame/commit/8b5a6e1)

### Trade, sign-in and the domain
- **Phoenix perps on Trade,** with its live order book as the default. [`e01dc48`](https://github.com/shaibuafeez/mysesame/commit/e01dc48)
- **Continue with Solflare** on the sign-in sheet. [`0ec8773`](https://github.com/shaibuafeez/mysesame/commit/0ec8773)
- **mysesame.app,** and a board that stays up when the venue rate-limits. [`93ebe9e`](https://github.com/shaibuafeez/mysesame/commit/93ebe9e)

### The phone app
- **Odds, practice mode, a first-run story and a Trade tab** in the Expo app. [`d2bb30b`](https://github.com/shaibuafeez/mysesame/commit/d2bb30b)

## Still to come before judging

- **Sesame Limits on mainnet.** Deployed to mainnet on 8 December (https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq), the same bytes as on devnet, where the public allowed and refused transactions are (see the README). Its first mainnet transactions, with real USDC, are in the README: a $5 stake allowed, a $6 stake refused, a revoke, and a $1 stake refused after it. New agents set up on the site use it since 8 December; none has placed a bet through it yet.
- **Real usage numbers.** Only numbers that can be checked on chain will be added, with their wallet addresses.

## Check it yourself

```sh
npm install
npx vitest run                      # app logic: 72 tests
cd onchain && anchor build && cd ..
LIMITS_IT=1 npx vitest run onchain  # Sesame Limits on a local validator: 25 tests
```
