# AGENTS.md: build Sesame for the Solana Perps & Prediction Markets hackathon

You are Claude Code working for Afeez (Quill Labs). Read this whole file before touching code. Where something is marked TODO, ask Afeez. Do not guess.

## 1. Mission and deadline

Win the Solana Perps and Prediction Markets hackathon with Sesame (live: https://mysesame.app, earlier preview https://sesame-ecru.vercel.app).

- **Submissions close Tuesday 8 December 2026, 4pm ET (10pm WAT).** Judging runs to 15 December. Plan to submit by Tuesday afternoon WAT, not at the last minute.
- **Prizes:** $50K from the Solana Foundation across six places ($9,900, $9,000, $8,500, $8,000, $7,500, $7,100). Separate $1K PREDICT pm-AMM bounty.
- **Judges:** Phoenix, Solflare, World. Their question: **"could this be a real product people will actually use?"**
- **Criteria:** (1) a real user and a real problem, (2) a working end-to-end demo, (3) a clear reason it is on Solana, (4) solid execution.
- **Only work built during the hackathon (from 1 December 2026) is scored.** Sesame already existed, so the submission must show clearly what is new. Keep a file `CHANGELOG-HACKATHON.md` at the repo root. Every session, add dated entries (WAT) of everything new: feature, why, commit or PR link, proof (tx signature, screenshot, test). The "what we built this week" section of the submission is written from this file.
- Rivals' entries are hidden until submissions close. Do not spend time on competitor research.

## 2. Positioning

Sesame answers Kyle Samani's **"Game-day mode for prediction markets"** in the Solana Foundation Request for Startups. The request describes:

> "a single live screen showing a football fan's open prediction-market positions across several games, built on top of existing trading and settlement layers."

So we do not build a new exchange or resolution layer. Markets come from Polymarket via Jupiter Predict, and the work goes into the live experience: one screen with your bets next to live scores, exposure you can read at a glance, discipline (limits), and social. Open the README and the submission by quoting this request.

Stack, as found in earlier review: Next.js app on Vercel; markets by Polymarket via Jupiter Predict; sign-in through Privy plus Phantom, Solflare and Backpack wallets; a limits program that is currently devnet only; a Swig smart-wallet path as an alternative for enforced limits. TODO Afeez: repo location and name, hosting and env var setup, RPC provider (the hackathon gives free OrbitFlare and Helius plans).

## 3. Build order (cut from the bottom if time runs out)

A half-working feature scores worse than leaving it out. Finish and verify each item before starting the next. Full bug detail is in `fix-list-v2.md` (TODO Afeez: copy it into the repo if it is not there).

### P0-1. Fix the round-2 bugs
Acceptance:
- A finished game ("Final") shows no buy buttons, shows the winning outcome as "Settled", and the order ticket is blocked.
- Every price, chance and amount shown in two places matches. Use one source: the same chance on a game row and on its ticket, one fill price in the public bet view and the live feed, and "Total in play" labelled honestly.
- Stale or thin prices show "Few offers right now" instead of a misleading number (check stale order books and mismatched market ids).
- "Worth now" shows "Live value, updates with prices" and a timestamp.
- Viewing someone else's book uses "They have a bet here" and "On their games", not "you" wording.
- Game pages load fast. Measure before and after, and write the numbers in the changelog (real measurements only).
- Also from the list if time allows: mobile bottom bar padding with `env(safe-area-inset-bottom)`, full width footer, search labels, People API 429 cache, `yosuku_theme` to `sesame_theme` migration.

### P0-2. Limits that are really enforced on mainnet
Today the Agent page says "Solana enforces that limit", but the limits program is devnet only and could not be found on mainnet. Fix that.
- Deploy a limits program to mainnet (or use the Swig path) that holds a **daily budget** and a **per-bet cap**, which the user can revoke.
- **Every Agent bet goes through it.** No path exists where the agent bets around the limit.
- The Agent page shows the **program id** and an **explorer link**. TODO Afeez: program id, upgrade authority plan, and whether to choose the custom program or Swig. Decide with him before building.
- Acceptance: one real mainnet transaction that is allowed, one that is refused for going over a cap (a refusal on devnet is fine if mainnet would cost real money), both with signatures saved in `CHANGELOG-HACKATHON.md` and shown in the demo video. Tests cover the cap edge cases.

### P0-3. No-money demo / replay mode
For judges blocked by location or without funds.
- A clearly labelled **"Demo mode, no real money"** banner on every screen while it is on.
- Uses **live data** (real games, real scores, real prices), with pretend funds and pretend bets. Never mixes demo bets into real books or real numbers.
- One click from the home page, no sign-in needed for the first look.
- Does not bypass geo-blocks for real betting. Demo mode is never a route to a real bet.
- Acceptance: a fresh browser, no wallet, can place a demo bet, see it next to a live score, and cash it out in under a minute.

### P1-1. Live rooms and social layer
Today the page says "Live rooms are not switched on yet" and "Video is not set up yet", and the People feed is empty. Judges see placeholders.
- Live rooms per game with real watch-together video where a stream exists (fallback poster with "Stream unavailable"), and a live feed of friends' bets.
- People feed with real content, follow other bettors, public book view.
- Do not fake activity, bots or seeded users. An empty room is better than a fake one.
- Acceptance: two real accounts in one room see each other's bets appear live.

### P1-2. iOS app on TestFlight
- Same game-day screen, live rooms and demo mode on iPhone. TODO Afeez: where the existing iOS app lives, Apple Developer account status, and the current build number.
- Acceptance: a public TestFlight link that installs and works end to end, linked in the submission.

### P2-1. Bet from X
Like Yosuku's X agent (see `/workspace/yosuku/agent.md` for reference, TODO Afeez: confirm what is reusable).
- A fan posts a bet, it lands in Sesame's live room, and the bet appears as a post.
- **Respects the same daily and per-bet limits as everything else.** Same enforcement path as P0-2.
- Acceptance: one real X bet end to end, with the post URL and tx signature in the changelog.

### P2-2. Solana Badge console
The Solana Badge from Breakpoint 2026 in London (BP Badge) runs small Lua apps, has an app store and a local mesh between badges. Docs: https://solana.com/breakpoint/badge and https://solana.com/breakpoint/badge/apps/docs. Afeez has a physical badge to film on. It can also run on the Seeker phone emulator.
- A handheld **game-day console**: live score, press a button to back a side, cash out, and **challenge the badge next to you over the mesh**.
- Inspired by one-hand play like the PIPS game console, but it must feel like **Sesame's own**: live games, friends betting each other, the on-chain limits. No copied art, names or code.
- Bets from the badge respect the same limits. TODO: confirm how the badge signs (read the docs, do not assume).
- Acceptance: a short clip of the real badge running it, plus emulator instructions in the README. Build this in the final day or two, only after P0 and P1 are solid.

### P3. MCP connector
- Lets AI assistants read the game-day book and place bets, reusing the pattern from Yosuku's MCP.
- **Every MCP bet respects the on-chain daily and per-bet limits.** Explicit user approval stays in the loop.
- Cut this first if time is short.

### Optional. PREDICT pm-AMM friends' bet room
Only if everything above is done and verified. The pm-AMM must be a **core** part of the product, not a mock, and that bounty weighs real on-chain traction (users, trades, volume) above all. If we cannot show real numbers, skip it. Docs: https://predict-pm-amm.dev.

## 4. Submission assets

All of these must exist before 4pm ET Tuesday:
- [ ] **Public repo** with README (quote of the RFS, what it is, how to run, program id, links) and `CHANGELOG-HACKATHON.md`.
- [ ] **90 second demo video:** the game-day screen, a real mainnet limits transaction and a refused one, demo mode, live room, iOS app, X bet, badge if built. Show only what really works.
- [ ] **TestFlight link** (public).
- [ ] **"What we built this week"** section: only items from `CHANGELOG-HACKATHON.md`, each with proof.
- [ ] Live URL, program id and explorer link, and the demo mode link.
- [ ] Any real usage numbers, exactly as they are, with wallet addresses that can be checked on-chain. TODO Afeez: numbers come from him and from the chain, never from you.
- [ ] Submit on the hackathon page (https://hackathons.solana.com/hackathons/perps-and-prediction-markets). Afeez does the registration and the final submit himself.

## 5. Hard rules from Afeez

**Git and deploys**
- **No `Co-Authored-By: Claude` lines (or any co-author trailer) in commits.**
- **Commit, push and deploy only when Afeez explicitly says so.** Work in the working tree, show the diff summary, and wait. No force pushes.

**Honesty**
- **Never invent metrics or user numbers.** If a number is not measured, write TODO or leave it out.
- **Never claim that the bot or agent wins, beats the market or has an edge, and never promise returns.** Agent value is discipline, limits, copying and convenience. An agent "flag" is an informational alert, not a recommendation.
- No token or airdrop talk anywhere, in the app, README, posts or video.
- Do not claim things are "enforced on Solana" unless the mainnet program really does it.

**User-facing copy**
- Friendly, plain English. Short sentences.
- **No em dashes and no en dashes** anywhere in user text. Use commas, full stops or "to".
- **Never use the word "bell".**
- **No emoji in the UI.** Use custom SVG icons.
- Custody wording is exactly: **"only you can withdraw"**.
- Keep the existing footer notices: 18+ only, not available in the US, South Korea and a few other countries, bet only what you can afford to lose.

**Geo and legal**
- **Respect geo-blocks: no betting for the US or South Korea, and the other blocked countries.** Never bypass, spoof or hint at a way around them. Demo mode is only for looking, never a loophole.

## 6. Working style

1. **Plan before coding.** At the start of each session, read this file, `CHANGELOG-HACKATHON.md` and the code you will touch. Write a short plan (what, files, how you will verify) and show it to Afeez.
2. **Small, verifiable steps.** One change at a time, with a test, a build or a live check after each. Do not refactor unrelated code. Do not start the next priority while the current one is broken.
3. **Test on devnet first.** Mainnet only with **tiny amounts and only when Afeez approves** each time. Never touch his keys or move real funds without that approval. Never print or commit secrets, and keep keys in env vars.
4. **Verify like a judge.** Open the live app in a fresh browser, with no wallet, then with a wallet, and click the whole flow before saying it works.
5. **Report at the end of each session:** what changed, files touched, what you verified and how, what is broken or unknown, and the next step. Update `CHANGELOG-HACKATHON.md` before you report.
6. **Time check.** Today is Thursday 3 December 2026 (WAT). Roughly: Thu to Fri P0, Fri to Sat P1, Sun to Mon P2 and the video, Tuesday morning submit. If you fall behind, cut from the bottom and tell Afeez what you cut.
7. When something is unclear, stop and ask. Do not fill gaps with guesses.
