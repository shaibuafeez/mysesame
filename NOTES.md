# Solana hackathon notes

Last updated: 2026-11-25

## The event: Perps and Prediction Markets (Solana Foundation)

- Page: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
- **The judge "World" is world.xyz**: a Solana prediction market (Phantom's prediction-market backend since July 2026, settles in CASH, Chainlink resolution, 150k+ markets incl. the World Cup). Its docs (docs.world.xyz) are behind a login and api.world.xyz answers 403 without access: ask them for access to add World as a venue.
- Main track (page read Dec 2): $50,000 over six places (1st $9,900, 2nd $9,000, 3rd $8,500, 4th $8,000, 5th $7,500, 6th $7,100), awarded by the Solana Foundation. **Judging the main track: World, Phoenix and Solflare** (organisations; no individual judges named).
- The one question judges ask: could this be a real product people will actually use? They look for a real user and problem, a working end-to-end demo, a reason it belongs on Solana, and execution quality.
- **Extended projects: only work built during the hackathon (from Dec 1) is scored.** The submission description must say what was added during the event. Submit needs at least one link (GitHub, live demo or video); edits allowed until close. Status Dec 2: live, 1,215 registered, 39 submissions.
- Sponsor bounties: PREDICT pm-AMM ($1K investment, not cash; pm-AMM must be the core venue), OrbitFlare free RPC (not judged).
- **Launch: Dec 1, 2026, 13:30 UTC. Submission deadline: Dec 8, 2026, 21:00 UTC.** Judging ends Dec 15, 2026, 21:00 UTC. (Page checked Nov 25; status still "scheduled".)
- The page now says "One week to build", not the platform's usual 14 days.
- Deadline has moved before: Sep 25, then Oct 9, then Dec 5, now Dec 8. Re-check it.
- Main-track rules are still unpublished (`rules: null`). Nothing on the page addresses work started before launch.
- Registered: 821 on Nov 25 (778 on Nov 22, 582 on Nov 10). Submissions stay private until after judging.
- Submission materials (all optional): GitHub repo, live demo (devnet or mainnet), pitch video (3 min max), technical video (5 min), team members, up to 3 sponsor tracks. Late submissions not accepted.

## Our entry: Sesame

One product, not a feature list. Updated 2026-11-22 after Solana's Request for Startups (#11 asks for exactly this):

> Game-day mode for prediction markets on Solana. Every game you follow on one board, each position next to its live score, your exposure organised, and the other markets on your games one tap away. Watch-along rooms make it social.

(Earlier pitch, now the social layer: live rooms where a caller goes live and viewers bet with or against the call, from the room, from X, or through their agent.)

- Venue: Jupiter Prediction API on Solana mainnet (Polymarket sports for game day; BTC 5m/15m rounds from Jupiter Forecast and Polymarket). Ported into this folder from our earlier Solana prototype.
- Live rooms: built earlier for our Sui app (`/live`, `infra/room-worker`). The room server does not depend on any chain; the board inside the room and the sign-in token need Solana wiring. Next to port, as watch-along rooms on a game's page.
- X predict and MCP: built for Sui (`suioverflow/x-relay` and the MCP package). Both need the bounded agent (see risk 1).
- Leave out of the pitch: meme rooms, parlays, leverage, Nautilus, Walrus.

## Build status (2026-11-22)

This folder is now the hackathon app: the Solana-only parts of our earlier prototype, ported clean (no Sui packages). Run with `npm run dev` (port 3417).

- Ported as they were: bot home (`/`), BTC rounds (`/rounds`), game day board (`/gameday`), game page (`/gameday/[id]`), wallet, all `/api/gd/*` and `/api/sol/*` routes.
- New, for Request for Startups #11:
  - **On your games** (board section): for games you hold or follow, the main spread, total and other lines you don't hold yet, both sides each, one tap to a filled-in ticket; plus your teams' next games. Information only, no ranking. API: `/api/gd/foryou`.
  - **Your book** (`/gameday/book`, header and tab bar): worth now, best and worst case (hedges counted once per game), exposure by game and by sport, settled wins and losses with claims. Maths in `lib/gd/book.ts`, 8 tests.
- Checked: typecheck, tests, production build; screenshots on desktop and phone with live Jupiter data and a public wallet in read-only mode. Not checked: a real order or claim through the new links (needs a funded wallet; the ticket and claim code is unchanged from the original).
- **Ticket, 2026-11-24:**
  - A quote older than 15 s refreshes on its own, up to 4 times, and the ticket says if the price moved.
  - If the transaction expires while the wallet is open, a fresh quote replaces it and the person signs again.
  - After sending, the ticket times our own order from signature to finalized ("Final on Solana in X ms").
  - Checked: 7 new tests, plus a browser run with a stand-in wallet and mocked venue replies.
  - Not checked: a real order. The ms figure in that run came from mocks.
  - Mainnet now reports finalized at the same slot as confirmed, within one slot of the newest block.
- **For people new to crypto (2026-11-24), using Privy (the user's choice):**
  - **Sign-in sheet:** email with a 6-digit code, Google or Apple, plus "I already use a crypto wallet". Privy creates a Solana wallet for each person, and our ticket is the only confirmation (Privy's popups are off).
  - **Header:** an account pill showing the dollar balance. Its menu has Add money, Your bets, Copy account address and Sign out.
  - **Add money sheet:** card or Apple Pay through Privy funding, a USDC-on-Solana transfer with the address, and network fees.
  - **Ticket:** checks the balance before quoting and offers "Add money".
  - **Wording:** every game day screen now uses plain words (bet, collect, confirm, receipt; no wallet, contracts, claim or Solscan).
  - **Wallet creation is ours to do.** Privy's automatic wallet creation (`createOnLogin`) only runs when people sign in through Privy's own window, and our sign-in sheet calls Privy's code and Google/Apple functions directly, so `Privy.tsx` calls `createWallet()` after sign-in when the account has no Solana wallet yet (found 2026-11-24, before any real sign-in).
  - **`/` now goes to `/gameday`.** The Bitcoin bot page moved to `/bot`.
  - **Code:** `components/gd/Account.tsx`, `components/sol/Privy.tsx`, `components/sol/Embedded.tsx`, `lib/sol/balance.ts`, `/api/gd/balance`, `/api/gd/solusd`. App ID and secret are in `.env.local`.
  - **Not checked:** a real Privy sign-in (it creates an account and sends an email, so the user does it), card funding (it must be switched on in the Privy dashboard), a real bet from a Privy account.
- **Renamed to Sesame (2026-11-24, the user's choice), as in "open sesame".** The mark (`components/gd/Mark.tsx`, `app/icon.svg`, `app/apple-icon.png`) is the cave door from the phrase, shut but for one blade of vermilion light in the crack; the crack sits off-centre like a market's odds, and hovering the brand opens the door wider. Wordmark: "sesame", Funnel Display 800. **Name clash, accepted for the hackathon:** sesame.trade is a social prediction-market app on Polymarket, and "Sesame Online" is a sports betting app; revisit before any public launch. Routes are still `/gameday/...`; the old Bitcoin bot pages were removed on Nov 29.
- **All of Jupiter Predict, built in (2026-11-24).** Game day used 11 of Jupiter's 27 prediction endpoints; it now uses every one that helps a fan:
  - **The crowd** (`/trades`): a live ticker of bets on the board, a "The crowd" tape with the games drawing the most money, and a per-game tape with where the money went. Jupiter returns only the last 20 fills across all markets, so the server keeps a 6-hour tape in memory (`crowd()` in `lib/gd/venue.ts`); it starts empty on each server start (and on every edit in dev).
  - **Records** (`/profiles`, `/history`): any wallet's right/wrong record, profit, volume, a P&L line, and an activity timeline with receipts, on Your book and in a profile sheet (tap any face). `/profiles/{owner}/pnl-history` and `/events/suggested/{pubkey}` answer **404 even with a key**, so the P&L line is rebuilt from the latest 300 history entries and suggestions come from the leagues a wallet bets on.
  - **Leaders** (`/leaderboards`): `/gameday/leaders`, by week, month or all time, by profit, volume or win rate, with podium and summary stats. Jupiter's own rows with profit but $0 volume are dropped; win rate needs 10+ settled calls.
  - **Depth** (`/orderbook`): the ticket shows what is on offer at each price and what a bet of this size takes; warns when a bet would average a worse price.
  - **Cash out all** (`DELETE /positions`): sells every open bet and collects every win, one transaction each. Jupiter refuses the whole batch when one bet has no buyers, so it falls back to building each bet alone and lists the ones that cannot sell yet.
  - **Search** (`/events/search`): ⌘K or / anywhere, or the header button.
  - Watch mode is now URL-only (`?watch=`), so a signed-in person can look at someone else's book; any link away returns to their own.
- **Jupiter rate limit is the main risk for the demo.** The free key allows 60 requests a minute per organisation; two open tabs plus a game page get close. The server now spaces calls (`JUPITER_RPM`, default 55 with a key), retries a 429 once, and serves the last good answer for 10 minutes. **Before judging, upgrade to Developer ($25/month, 600 a minute)** and set `JUPITER_RPM=550`. The key in `.env.local` was pasted in chat; replace it.
- **US judges** can use everything except betting (Jupiter blocks US and South Korea; we also block IR, SY, CU, KP). Plan: a demo video of a real bet from Nigeria, and possibly a practice mode with play money (not built; ask the user).
- **Every bet needs SOL, not just USDC.** Measured on real mainnet orders: the fee is under 0.0001 SOL, plus a deposit of 0.006–0.0075 SOL per order (about $0.50 at $70 per SOL), most of it refunded when the bet closes. Privy's `sponsor` option covers only the fee, not the deposit. For now the app asks for a little SOL in plain words. Better fixes, not built:
  - card funding buys SOL, then a one-tap swap to USDC that keeps some SOL back;
  - or we top up new accounts from a sponsor wallet.
- **Infrastructure found broken on 2026-11-24:**
  - Pyth Hermes now returns 401 to keyless requests, so the bot page's BTC price (`lib/sol/spot.ts`) is probably broken too. SOL price now comes from Jupiter's price API, with Coinbase as fallback.
  - Solana's public RPC rate-limits browsers (403), so balances are read server side. Get our own RPC (OrbitFlare or Helius) before judging.
- **Bet links (Blinks): held.** Blink clients can fetch through their own proxy, so our server can't see the bettor's country, and a US user could get a Jupiter order through us. The safe version is a share card that opens the filled-in ticket on our site.
- **Match video: never embed broadcast streams** (no rights). Use watch-along rooms as a second screen, "where to watch" links, and official free streams only where a league posts them (YouTube, FIFA+, UEFA.tv).
- Not built yet: watch-along live rooms, the allowance (Swig test), X predict and MCP on Solana, the badge app. No git repo yet.

## Solana Request for Startups (published 2026-11-09, 11 requests)

Page: https://solana.com/request-for-startups (blocks scripts; read via Solana Compass and crypto.news).

- **#11 Game-day mode for prediction markets** (Kyle Samani, Chairman, Forward Industries): a live interface for fans following several games; open positions next to live action; exposure and outcomes organised; markets suggested from the games and positions a fan already follows; built on existing trading and settlement layers. **Our earlier game day prototype (`/gameday`, built Nov 12-13) already covers most of it.** Gap: suggestions (it currently shows information only, never suggestions).
- **#8 An AI financial advisor in your wallet** (Rishin Sharma, Head of AI, Solana Foundation): knows holdings and goals, explains moves, executes only with explicit approval. Partial fit: the agent and MCP.
- **#4 Security for the agentic age** (Robert Chen, OtterSec): adjacent to the agent allowance.
- No fit: housing futures, AI inference marketplace, entertainment finance, exotic collectibles, attention tokens, perps market share (Toly), stablecoins, startup fundraising discovery. No hardware request (badge stays a side demo).
- Support: Solana Builder Program (grants, go-to-market, tools, hiring, credits; apply "once there is something to show"; sizes unpublished). A follow-up build challenge is "coming next", with no dates or prizes yet.
- Related: Jupiter Predict added Polymarket-powered parlays on Nov 6.

## Solana improvement proposals (SIMDs), checked 2026-11-24

All 143 merged SIMDs and the open ones were read. Mainnet status was checked on chain (feature accounts) at slot 473,296,990. None adds delegation or allowances, so the allowance still has to come from Swig. These are the ones that matter:

- **Use (live on mainnet):**
  - **Alpenglow** (SIMD-0326), live since Oct 21 (epoch 1064): about 150 ms finality targeted, down from about 12.8 s. No independent measurement is published yet, so measure our own send-to-final time and show it on the ticket.
  - **200 ms slots** (SIMD-0525).
  - **Passkey verification** (secp256r1 precompile, SIMD-0075). Swig has a `secp256r1` authority type, so a fan's Face ID passkey can own the wallet. The passkey cannot pay fees, so the app pays them.
  - **Transaction V1** (SIMD-0385 + 0296), live since Sep 15: 4,096 bytes instead of 1,232. It has no lookup tables and keeps the 64-account limit. Only Backpack signs v1 so far (since Oct 2); Phantom and Solflare have not announced support.
- **Side effect of 200 ms slots:** a transaction's blockhash expires after a fixed number of slots, so a built ticket now lives about 30 s instead of about 60 s. Our ticket allows signing up to 20 s after the quote, so a user who waits more than about 10 s in the wallet fails. Fix: requote automatically when the blockhash expires.
- **Watch (not live):**
  - **CPI nesting limit raise** (SIMD-0268): accepted, but not on mainnet. A Swig-wrapped Jupiter order adds one call level.
  - **Disable legacy and v0 transactions** (SIMD-0646, open PR): Jupiter returns v0 today.
  - **Remove durable nonces** (SIMD-0723, open since Nov 5): don't design badge bets around pre-signed nonce transactions.
  - **Remove precompiles** (SIMD-0568, open): replaced by secp256r1 syscalls (SIMD-0565), not yet on testnet. Not a risk before Dec 5.
- **No use:** the other ~120 cover validators, staking, rent, loaders, votes and cryptographic syscalls.

## APIs, checked 2026-11-24

- **Venue: keep Jupiter's Prediction API.** The user pays the venue fee plus an equal Jupiter fee. No developer revenue share found.
- **DFlow Prediction Markets API** (Kalshi markets as SPL tokens): not for the hackathon.
  - Every buyer must pass Proof KYC (government ID plus selfie, through Stripe Identity), which kills a one-tap demo.
  - Production needs an API key: our probe got a 403 without one, and the dev hostname in QuickNode's guide no longer resolves.
  - Fills are asynchronous (intent first, filled later).
  - Sports: soccer 3-way markets confirmed; spreads and totals not confirmed. Geo rules not published.
  - Upside for later: positions are plain tokens in the wallet, Kalshi Builder Codes pay builders on volume, and there are $2M in Kalshi builder grants (kalshi.com/builders).
- **RPC:** OrbitFlare (hackathon sponsor, free) with Helius as fallback. Also get `JUPITER_API_KEY` (risk 7).
- **Wallet and onboarding:**
  - Swig (passkey plus on-chain allowance in one) if the Swig test passes.
  - Privy as fallback. It has built-in onramps.
- **Onramps** (a new wallet has no USDC):
  - MoonPay headless onramp: Apple Pay and card in 100+ countries, Solana USDC.
  - Stripe: no Solana USDC in the EU; application required.
  - Coinbase Onramp: US-first, but Jupiter blocks the US anyway.
  - All need partner approval, so they're unlikely before Dec 5.
- **Sharing:** Solana Actions/Blinks for "bet from X" links. Dialect for alerts.

## Risks

1. **No bounded agent on Solana yet.** X predict, MCP and badge betting all depend on an allowance: "the agent can trade your money but cannot take it". On Sui, Move enforces that. On Solana it does not exist yet. Research on 2026-11-22:
   - Jupiter Prediction API: the owner wallet is the only documented signer; no delegate, payer or session field. Forecast (the BTC up/down rounds) must go through `/execute` with the build's `context`; Polymarket keeper orders may go through your own RPC. Jupiter simulates every order before returning it.
   - **First choice: Swig** (on-chain smart wallet). The agent gets a role or session key limited to the Jupiter programs plus a USDC spend cap and an expiry; funds and positions stay in the user's Swig wallet. Swig documents a Jupiter swap example, but nothing about Jupiter Prediction. Unconfirmed: whether a Swig-wrapped order is accepted by `/execute` and fills, whether a program-only role blocks raw USDC transfers, and whether the escrow deposit counts against the cap. Also check that the wrapped transaction fits in 1,232 bytes (otherwise use v1, which only Backpack signs) and stays inside the CPI nesting limit (SIMD-0268 is not live). Needs a ~$10 mainnet test.
   - **Fallback: Privy (or Turnkey) policy signer.** Signs Jupiter's transaction unchanged, so it works with `/execute`. Limits are enforced in their enclave, not on chain, and the user trades from an embedded wallet.
   - **Ruled out:** SPL token delegate (the agent would own the positions, which is custody), and our own Anchor vault calling Jupiter (the keeper program's ID and interface are not published).
   - If both fail: a Blink or link reply the user signs with one tap, stated plainly.
2. **Prior work.** Main-track rules are not published, and our earlier Sui app was entered in Sui Overflow 2026. State openly that this is the Solana build, and keep the new Solana code dated inside the window.
3. **Geo-blocking.** Jupiter's Prediction API refuses US and South Korea IPs (Polymarket also blocks OFAC-sanctioned countries). A US-based judge opening the live site cannot place a trade. The demo video has to carry the proof; consider a read-only view for blocked visitors.
4. **Kitchen sink.** Our own earlier masterplan found kitchen-sink entries lose. Pitch one product (game day), with watch-along rooms, X and MCP as layers on it. Keep the BTC bot and rounds out of the main pitch.
5. **Venue limits.** Jupiter Prediction API is in beta: $5 minimum per order, $250 maximum on Forecast rounds. Routes calling it must run in EU regions.
6. **Dates can move.** Launch is Dec 1, 13:30 UTC; the deadline has moved three times. Plan to Dec 8, 21:00 UTC, and check the page every few days.
7. **Keyless Jupiter rate limit.** Without `JUPITER_API_KEY` the Prediction API allows 0.5 requests a second for the whole server. The board, scores, books and "On your games" share short caches, but a demo with several viewers can hit 429s. Get a key from the Jupiter developer portal before judging.
8. **pm-AMM bounty: skip.** pm-AMM would have to be the core venue, and the prize is a $1K investment, not cash.

## Sources

- How it works: https://hackathons.solana.com/how-it-works
- Entrant research notes (Nov 10 snapshot): https://github.com/akhilexx/helm
- pm-AMM: https://github.com/sparkfun-labs/pm-amm

## Nov 24: esports streams, every category, first-visit intro, new book page

- **Esports on the board** (Jupiter category `esports`, read once a minute): Dota 2, CS2, Valorant. Scores read as maps won ("34-27|1-0|Bo3" → 1–0).
- **Streams**: Polymarket's public event API names each esports market's resolution source (twitch.tv/BLASTDota, kick.com/cct_cs6). `streamsFor()` batches slugs, caches 10 min. The game page has a click-to-play player (Twitch/Kick/YouTube embeds, muted autoplay; nothing loads from the platform until play). Live Twitch matches use Twitch's preview frame as the tile photo. Traditional sports get no stream: broadcasters hold the rights; do not embed unofficial streams.
- **Categories**: a bar under the header on every page (Sports, Esports, Politics, Crypto, Economy, Culture, Tech, Finance, Weather). `/gameday/c/[cat]` lists the 40 busiest questions; `/gameday/q/[id]` lists every answer with Yes/No prices and the same ticket (Ticket now takes any event id).
- **First visit**: the board opens with "Bet on what happens next", a worked example on a real live price ($10 at 54¢ → $18.52), and category tiles. Hidden once someone holds a bet or presses "Got it" (localStorage).
- **Your book**: signed out shows one headline, three benefits and a real public book; signed in shows one summary card, a card per bet (bought → now, paid / worth now / pays if right), questions outside sports, and Settled only when something settled.
- **Disk**: the Mac had ~300 MB free on Nov 24; `next build` was not re-run for these changes (tsc, lint on new files and 15/15 tests pass).

## Nov 25: dark mode

- Uses the site's one theme system (`lib/theme.ts`, key `sesame_theme`): a stored choice wins, else the device setting, else dark. The root layout's blocking script paints it before the first frame; `ThemeSync` re-applies it. The header switch (`components/gd/Theme.tsx`) calls `setStoredTheme`.
- `gd.css` tokens: `--i` (ink RGB for tints/hairlines), `--sh` (shadow RGB, black in dark), `--on-ink` (text on ink buttons), `--inkbox` (emphasis blocks that stay dark in both themes), plus `--raise --hover --press --glass --head --sheet --shimmer --track2 --soft2 --warn* --*-soft`. Dark values live in two blocks under `prefers-color-scheme` and `:root[data-theme="dark"]`.
- Anything over a photo keeps fixed white/dark glass; team crests stay on white. Backdrops (`.gd-scrim`, `.gd-modal-bg`) use `--sh`, never `--i`.
- Also fixed: a bad edit on Nov 24 had duplicated ~520 lines of gd.css; removed.
- Not themed: Privy's sign-in modal (its own light theme).
- Nov 25, later: dark palette changed to true black at the user's request (page #000000, cards #141414, raised #1F1F1F/#2A2A2A, text #FFFFFF, muted #8E8E93). The warm brown-black (#0F0E0D) was rejected.
- Nov 25: streams are no longer a "Watch the match" section. The scoreboard has a **Watch live** chip (live matches with a stream); it swaps the scoreboard for the player in place. Under the video one bar: score, each side's live price (tap → ticket), full screen, close. Full screen uses the Fullscreen API on the player section (so the bar and ticket come along), or an in-page fixed layer where pages cannot go full screen (iPhone). The ticket opens over the video on computers and in full screen; on a phone outside full screen it is the usual bottom sheet. Board tiles for streamed matches open with `?watch=1`.

## Nov 25: iOS app (phase 1) — `mobile/`

- Expo SDK 54.0.38, React Native 0.81.5, expo-router 6 (same stack as the other Expo apps on this Mac). Bundle id `xyz.quilllabs.sesame`. Runs in Expo Go; Metro on port **8091** (8081 belongs to suioverflow/mobile).
- Backend is the website: `src/api.ts` calls `/api/gd/*` at `EXPO_PUBLIC_API_URL` (default `http://localhost:3417`, which the simulator reaches). A real phone needs the deployed URL.
- Reuses `lib/gd/types.ts` (types) and `lib/gd/book.ts` (summarise) directly: `metro.config.js` watches `../lib/gd`.
- Screens: Live (big game with tappable prices, live list with sport filter, coming up), Markets (esports + 7 question categories), Question (Yes/No prices), Game (scoreboard, Watch live in place via WebView, markets by type), Book (intro + real public book), Leaders (DiceBear characters, same seeds as web). Ticket is a native sheet (amount, live order-book price, payout). Light/true-black follows the phone.
- Links: `exp://127.0.0.1:8091/--/game/<id>?watch=1&m=<market>&side=yes` opens a game playing with the ticket up.
- Not yet: Privy sign-in + embedded Solana wallet (needs a dev build and a Privy mobile app client), placing/selling bets, search, alerts, profile sheets, app icon/splash, TestFlight.
- Expo Go's first-run dev-menu intro is skipped in the simulator with `defaults write host.exp.Exponent EXKernelDisableNuxDefaultsKey -bool true` (and `EXHomeIsNuxFinishedDefaultsKey`).

## Nov 25: motion system (fluid-motion skill) + live bars

- New personal skill `~/.claude/skills/fluid-motion/` (SKILL.md + references/web.md, react-native.md, sources.md): decision rules, motion tokens, patterns, checklist; sources graded by strength. Built from Emil Kowalski's standards/essays, Benji Taylor's "Family Values", Apple Liquid Glass notes, React/MDN/Expo/Reanimated docs.
- Web: tokens `--ease-out / --ease-in-out / --ease-drawer / --dur-*` in gd.css; every overshooting curve replaced. Phone ticket is a floating tray rising on the drawer curve. Game cards (`data-vt`) morph into the game page's scoreboard via View Transitions (`components/gd/ViewNav.tsx`; the game page draws its scoreboard from board data at once and calls `finishViewNav()`); header holds still. Phone tab bar compacts on scroll down. Prices roll digit by digit (`components/gd/Roll.tsx`).
- App: `src/motion.ts` tokens (Apple-style springs); tab bar compacts on scroll (`src/barScroll.ts`, shared `barCompact`); ticket is a floating tray with drag-to-dismiss (react-native-gesture-handler ~2.28); game/question screens `fade_from_bottom` (true card→page morph needs Expo SDK 55 / Reanimated 4.8); prices roll (`src/roll.tsx`).
- The pulsing red live dot is gone (user: archaic): live is three thin rising/falling bars — vermilion on paper, white on photos/video — web `.gd-dot` and app `Dot`.
- "<N% chance of yes" on yes/no questions made smaller (web 22px, app 19px; app question header 28px).

## Nov 25: Swig agent allowance — proven on chain (locally, Swig's real mainnet program)

- **Swig cannot own a Jupiter bet.** Jupiter's prediction order (`POST /orders`) comes back as a v0 transaction already signed by a Jupiter key (`AJooF3xRkSx1PUC5Y9dNZHy9LMHcx5xKhPxj4iW4jepf`), and the prediction program's instruction (`3ZZuTbwC6aJbvteyVxXUS7gtFYdf7AuXeitx6VyvjvUp`) requires that signer. Wrapping the order in Swig's sign instruction changes the message, which voids Jupiter's signature; the API has no smart-wallet / co-sign path. Order tx: 855 bytes, 2 lookup tables, compute budget ×2, ATA create, a Jupiter v6 swap, then the prediction instruction. `/orders` checks the owner's USDC balance first (INSUFFICIENT_FUNDS for an empty wallet).
- **Design that works: allowance → pocket.** The user's USDC sits in their Swig wallet (root = the user's key). The agent gets a Swig role: `programLimit(Token Program)` + `tokenRecurringDestinationLimit({ mint: USDC, recurringAmount, window (slots), destination: the agent pocket's USDC account })`. The agent tops up its pocket within the allowance and bets from the pocket with Jupiter's normal order (Jupiter's signature intact); winnings go back to the Swig wallet.
- **Proven:** `spikes/swig/allowance.mjs` (SDK `@swig-wallet/classic` 3.0.0) against Swig's mainnet program (`swigypWHEksbC64pWKwah1WTeh9JXwx8H1rJHLdbQMB`, dumped to `spikes/swig/swig-mainnet.so`) on a local validator: $5 and $15 into the pocket pass; $1 over the $20 limit is refused (Swig error 0xbd8); $1 to any other account is refused (0xbbe); a $5-per-30-slot role spends, is refused, then refills after the window. 7/7 checks.
- **Tooling:** Swig's program is SBPF v3 built for the runtime mainnet runs (Agave 4.4.0); local Agave 3.1.11 can't parse it ("invalid file header"). Solana 4.4.0 was installed separately in the session scratchpad (`agave-install init -c <dir>/config.yml --data-dir <dir> --no-modify-path v4.4.0`); the global active release is still 3.1.11. Run: `<4.4 bin>/solana-test-validator --upgradeable-program swigyp… spikes/swig/swig-mainnet.so none --reset`, then `node spikes/swig/allowance.mjs`. Devnet's RPC faucet is closed (410; faucet.solana.com needs GitHub + CAPTCHA, a user step).
- **Still unproven (needs the user's real-money test):** the pocket placing a Jupiter bet and Jupiter filling it (expected: it's an ordinary wallet), and winnings flowing back. The pocket key's custody is the open design choice (Sesame's server, bounded by the allowance, or a Privy server wallet with a policy).
- Swig audits listed in its README: Accretion (2025), Halborn (Aug 2026). License AGPL-3.0.

## Nov 26: The betting agent, built (website + server; iPhone app in progress)

Designs: canvas https://claude.ai/artifact/SDDQgapDNSqfN5EjDASsNx (light + dark). The user asked for less text and "normal fonts": the whole game day (website `.gd`) and the iPhone app now use the system font (San Francisco). Funnel is gone from both (mobile F tokens are now weights).

**How it works**
- Limits (`lib/gd/agent.ts`): daily $20/$50/$100 (Solana-enforced, lock icon), per bet $5/$10/$20 (Jupiter's minimum is $5), sports, stop after 1–3 losses (agent rules). Default $20 a day, $5 a bet.
- Setup = one transaction the user signs (`lib/agent/swig.ts`): create a Swig wallet (user = root) + agent role (Token Program only, `tokenRecurringDestinationLimit` daily → pocket's USDC account), create both USDC accounts, move the first day's USDC in, send the pocket 0.03 SOL and the agent 0.005 SOL for fees/deposits. **Dry-run on mainnet against Swig's real program passes: 877 bytes, ~0.041 SOL cost.** Shortfalls (USDC vs SOL) are named before signing.
- Engine (`lib/agent/engine.ts`): waiting bets ("Back X under 40¢") fire when Jupiter's price is at/below the line: agent tops up its pocket through Swig (chain refuses over the daily limit), then the pocket places a normal Jupiter order, signed server-side (Jupiter co-signs). Runs on each owner poll (≤ every 10 s) and from `GET /api/gd/agent/tick` (Bearer CRON_SECRET) for a schedule.
- Access: website signs "Sesame agent / Wallet / Time" once → token on the device. The private link token (`/api/mcp/<token>`) is for AI apps and the iPhone app; it can ask, cancel, pause and edit agent rules, never raise the daily limit or move money. Reset link = website only.
- MCP server (`lib/agent/mcp.ts`, `app/api/mcp/[token]`): tools whats_on, agent_status, ask_agent, cancel_bet, pause_agent. Detects Claude / ChatGPT / Grok and marks them connected.
- Website: `/gameday/agent` (sign in → limits → approve sheet → "Agent on" → controls, limit-reached sheet), `/gameday/agent/connect`, "Agent" in the header and phone tab bar, strip on the board, "Ask your agent" on every game, the agent's bets in Your book, a toast when it bets. `/gameday/agent/preview?s=…` is a development-only fixture page for screenshots (404 in production).
- Tests: `scratchpad/api-test.mjs` style end-to-end run — 31/31 (sign-in, setup refusal, ask/limits/sports/pause/rules, link, MCP initialize/list/call, Claude marked connected, reset kills old link). vitest 15/15, tsc clean, eslint clean on the new files.

**Nov 27 additions**
- iPhone app: Agent tab (Live, Markets, Agent, Book, Leaders), controls, edit (daily locked: changed on the website), limit-reached sheet, Connect screen, board strip + badges, "Ask your agent" sheet on game pages, agent bets in Book, toast. The app links to an agent with the private link (sesame://agent?t=… or paste). Screens checked in the simulator light/dark; taps not driven from the command line.
- Football fix: Jupiter's football winner markets are labelled "Yes" with the team in the title. `sideLabel()` in lib/gd/agent.ts names sides everywhere (parser, MCP, hints).
- Money controls on the website: Add money (person signs USDC → Swig wallet; dry-run on mainnet passes, 385 bytes), Withdraw (pocket swept back by the server to the owner's own account, Swig wallet returned with the owner's root role signature), and changing the daily limit (Swig role update the person signs, recorded only after Solana confirms). These three are website-only.
- MCP retries Jupiter's "busy" (429) answers and passes Jupiter's message through.
- End-to-end test now 37/37.

**Not done / needs the user**
- First real setup + bet on mainnet (user signs; needs ~$20 USDC + ~0.05 SOL). Engine's Jupiter step is untested until then.
- Withdraw's Swig-wallet step and the daily-limit update can only be exercised against a real Swig wallet (or a local Solana 4.4 validator); untested so far.
- Deploy: `.data/agents.json` must become a real database on Vercel, set `AGENT_KEYS_SECRET` and `CRON_SECRET`, and a schedule for `/api/gd/agent/tick`.
- Local validator testing of the Swig parts needs Solana 4.4 (Swig is SBPF v3); the installer stalled on Nov 26 and was removed. Mainnet simulation is the current check.

## Nov 27: Deploy prep

- Git: repo initialised, first commit c4c5e7f (no .env, .data or node_modules). The Swig program dump and spike node_modules are ignored.
- Vercel: folder linked to project **sesame** (team "cyber's projects", user cybire1). `vercel.json` sets functions to **fra1** (Jupiter refuses US IPs; Vercel's default is iad1).
- Database: **Neon Free** (`sesame-agents`, fra1), connected to all environments; `DATABASE_URL` etc. pulled into .env.local. (Upstash was the first idea, but its CLI plan list had no free tier.) `lib/agent/store.ts` uses Neon when deployed (`VERCEL` set) or with `AGENT_STORE=db`; local dev keeps `.data/agents.json` so tests never touch live data. Table `sesame_agents(owner, data jsonb, version)`, optimistic updates. Note: dev, preview and production share this one database.
- `scripts/agent-e2e.mjs`: the agent end-to-end test (37 checks) — `node scripts/agent-e2e.mjs` (file store) or `STORE=db …` with the dev server started as `AGENT_STORE=db AGENT_KEYS_SECRET=… npm run dev`. Both pass.
- Schedule: `agent-tick` every 15 minutes (works on Hobby; Pro could run every minute) → private function `app/api/gd/agent/tick/route.ts` wrapped in `handleSchedule` (@vercel/schedules 0.0.3). No CRON_SECRET needed. The local CLI (59) rejects the new `schedules` format; `npx vercel@67.0.0 build --prod` builds clean and registers it.
- Still to do before deploying: rotate PRIVY_APP_SECRET and JUPITER_API_KEY and set them in Vercel production with NEXT_PUBLIC_PRIVY_APP_ID, NEXT_PUBLIC_SOLANA_RPC_URL (own RPC recommended), DEEPSEEK_API_KEY (optional), AGENT_KEYS_SECRET (random, keep it forever: it decrypts agent keys); add the production domain in Privy's allowed origins; raise the Jupiter plan; then `vercel deploy --prod`. The app then needs EXPO_PUBLIC_API_URL pointed at the deployed site.
- **Deployed Nov 27:** https://sesame-ecru.vercel.app (Vercel project sesame, built remotely with `npx vercel@67.0.0 deploy --prod`; commit 307d4e1). Checked live: /gameday, /gameday/agent, /gameday/agent/connect 200; 99 games from Jupiter via fra1; agent API reads Neon; MCP rejects bad links; preview page shows "not found" (status 200 because the layout streams). Schedule `agent-tick` active in production. Production env: NEXT_PUBLIC_PRIVY_APP_ID, PRIVY_APP_SECRET, JUPITER_API_KEY, NEXT_PUBLIC_SOLANA_RPC_URL, DEEPSEEK_API_KEY, AGENT_KEYS_SECRET (random; never change it), Neon vars. Keys were not rotated (user's call: hackathon project).
- Left for the user: add https://sesame-ecru.vercel.app to Privy's allowed origins (sign-in fails on the live site until then).

## Nov 28: Social — follow, Same bet, live rooms (website and app)

- **Follow + Same bet (website, live-ready):** Leaders became **People** (Following | Top). Follows are kept on the device (localStorage `sesame.people`, ≤20). `GET /api/gd/people?owners=` returns each followed wallet's recent bets (Jupiter history, one read per wallet cached 90 s, fills grouped per market within 10 min) with today's price for up to 5 games. "Same bet" opens the game (or question) page with `?m=&side=&from=&px=`, and the ticket shows "Same as 4RUn…D51P · They got 48¢". Follow button + their open bets on every profile sheet; "Following" row on the board; toast when a followed bettor bets. Design canvas: https://claude.ai/artifact/9kSdYCLAxNfi2w1Lbndo2E
- **Jupiter rate limit is the main risk:** the free plan (55 requests/min budget in lib/gd/venue.ts) is easily hit by the feed + board + app polling together, and some people then come back empty. The Developer plan (600/min) fixes it.
- **Live rooms (ported from our earlier Sui app's live worker):** `infra/live-worker` (Cloudflare Worker, Durable Objects Live + Lobby, Cloudflare Realtime relay for video). Rooms are keyed by the streamer's wallet; the site signs a pass (`lib/live/token.ts`, `GET /api/gd/live/token?room=`, needs the website sign-in token) with `LIVE_KEY`; the streamer's filled bets are announced to viewers instantly (Ticket `onPlaced`) and also read from Jupiter. Screens: "Live now" (board + People), `/gameday/live/<wallet>` (video, LIVE timer, viewers, Follow, cheer, the game's prices, their bets with Same bet, chat), `/gameday/live/go` (camera, pick a live game, Go live, End). Tests: `scripts/live-e2e.mjs` (14/14 against `wrangler dev`), `scripts/live-host-sim.mjs` plays a streamer for screenshots. The streamer's side (real wallet + camera publishing) is not tested end to end yet.
- **Deployed:** `sesame-live` worker on the user's Cloudflare account (its workers.dev subdomain still carries the old project name; rename it in Cloudflare, then update `NEXT_PUBLIC_LIVE_URL`). Vercel production has `NEXT_PUBLIC_LIVE_URL`. Still needed: run `sh scripts/live-setup.sh` in a terminal (sets `LIVE_KEY` on the worker and Vercel, and the Realtime SFU app id/secret on the worker), then redeploy the site. Without the Realtime keys rooms run with chat and bets but no picture.
- Local dev: `cd infra/live-worker && npx wrangler dev --port 8787 --local` with `.dev.vars` LIVE_KEY; `.env.local` has the matching `LIVE_KEY` and `NEXT_PUBLIC_LIVE_URL=http://127.0.0.1:8787`.
- **App:** the Leaders tab is now People (Following | Top, `?tab=top`), follows kept on the phone (`sesame.people`), feed cards with Same bet (game or question screen with m/side/from/px; the ticket shows "Same as …"), the board's Live now + Following rows, a follow toast, and Live now rooms open the website's room in a WebView (`app/live/[key].tsx`; needs `EXPO_PUBLIC_LIVE_URL`). Dev-only `…/leaders?seed=1` follows this week's top 4. Not tapped in the simulator: Follow, the switch, Same bet from a card, the toast; Live now in the app not seen (Metro ran without the variable).

## Nov 29: Add money, rebuilt
- **Sheet** (`components/gd/Account.tsx`): one big amount ($20 / $50 / $100 or typed; a number pad on touch phones), the payment method (Apple Pay where the device has it, else Card), **Add $X**, and "Deposit crypto instead" (a real QR of the account address, shortened address, Copy / Share). After paying: "Adding $X" until the balance rises, then "$X added". Card payments run through Privy funding (Stripe and MoonPay are switched on in the Privy dashboard); minimum $20.
- **Network fees are never shown.** `lib/sol/feeKeeper.ts` keeps ~0.03 SOL in signed-in accounts from their own USDC through Jupiter's Swap API v2 (`app/api/gd/swap`, USDC↔SOL only, capped at $15 / 0.3 SOL). Under 0.01 SOL it swaps $10 gasless (Jupiter pays the fee; minimum ~$10), then returns the extra SOL as USDC. Wallet-app users are left alone. Checked: Jupiter returns a gasless order for $10.50 → 0.148 SOL. Not checked: a real swap from a funded account (needs real money; the user does it).
- Not done: crypto deposits from other networks (Privy's cross-chain bridging box didn't tick); the iPhone app has no Add money yet (no sign-in there).
- Dev preview of each state: `/gameday/preview-money?v=amount|crypto|waiting|done`.

## Nov 29: the outside review's fix list (29 items), done locally, not committed
- **Speed:** Privy loads after first paint (`components/sol/Privy.tsx` + `PrivyInner.tsx`; first-load JS 847 → 354 KB gz). Board and game pages fetch their data on the server (`app/gameday/page.tsx`, `[eventId]/page.tsx`, 3.5 s cap) with a hydration-safe clock (`NowProvider`/`useNow` in `lib/gd/client.ts`). `app/gameday/loading.tsx` answers every click at once. Polymarket's geoblock is asked only when our edge has no country. Measured before: live game page 5.8 s to tappable prices on a throttled phone; recheck after deploy (target < 3 s).
- **Reliability:** `cached()` in `lib/gd/venue.ts` is backed by Vercel's runtime cache (fresh copy per key TTL, last good copy 10 min, shared across instances; `@vercel/functions`). Screens show an "Updating" pill, never error text; first loads retry at 2/4/8 s. "See someone's live bets" checks the rolling tape + weekly top bettors with one positions call each, confirms the book renders games, keeps the last good wallet 24 h, answers instantly and is refreshed by the 15-min schedule.
- **Book:** summary adds "If every bet loses" and "Most riding on" (Kyle Samani's RFS #11: legible exposure).
- **Trust:** ticket price line ("Price = chance: 70¢ pays $1 if right"), spread before quoting, "Max $25 per bet", cash-out line; geo note by both Sign in to bet buttons; footer on every page; `/gameday/terms`, `/gameday/privacy`; dismissible first-visit intro (cookie `sesame_intro`).
- **Data:** question cards lead with the market the question asks about; close dates from the leading/latest market ("Awaiting the result" when past); chances use the buy/sell midpoint (`lib/gd/odds.ts`), game sides scale to 100%; search drops finished games and includes open questions; last known score kept per game.
- **UI/copy:** solid header; `/gameday/c/sports` → board; branded not-found; Alerts tab only with alerts; tab aria-labels; stream "Not playing?" hint + "Stream unavailable" poster; ticker scrolls only when it overflows; readable names for wallets (`nameOf` in `lib/gd/people.ts`); People/Book/Agent one-line pitches; "Map winner"/"Map spread"; generated share image (`app/opengraph-image.tsx`).
- **Open:** footer Contact (needs the user's address); the live-video worker's workers.dev subdomain still carries the old name (rename in Cloudflare).

## Nov 30: fix list round 2 (local, not committed)
- **Finished games:**
  - No buy buttons once the score feed says Final (`isOver`).
  - Rows show "Settled" with a WON / LOST tag (`settledSide`: the result, else a price pinned at 97¢+ or 3¢-).
  - The ticket refuses ("This game is over"), the odds bar hides, and the heading reads "Results".
  - Applies on the game page, the video view and the live rooms.
- **Someone else's book:**
  - "They have a bet here", "On their games", "They bet on this", "Since they bought", "Their other games".
  - "Put in" instead of "You put in".
- **One number everywhere:**
  - Chance = unscaled mid price on the board bar, the market rows and the ticket. The scaling that made 70% vs 71% is gone.
  - The ticket's price line now reads "Buy price X¢".
  - "Avg. price" instead of "Bought at". A multi-bet game card says "Total in play".
- **Thin books:** buy + buy ≥ $1.15 (`isThin`) shows "Few offers right now", no chance, and disabled prices.
- **Worth now:** "Live value, updates with prices · HH:MM:SS" on the book summary and the public preview.
- **Own book:** it already existed for signed-in users. "Biggest swing (now)" now shows from one game up and prefers a live game.
- **Ticket:** adds "Cash out any time at the live price." The header Limits pill is removed (still in the account menu and footer).
- **Sesame Limits (our own Solana program),** `onchain/programs/sesame-limits` (Anchor 0.31.1). Program id `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq`.
  - Vault PDA, per-bet cap, daily budget, revoke. Client: `lib/agent/limits.ts`; agent money flow: `lib/agent/limitsWallet.ts`.
  - The routes and the engine switch per agent (`swig.kind === 'limits'`); new agents use it when `AGENT_LIMITS=1`.
  - The Agent page links the limits account, or the program (devnet until mainnet).
  - Tests: `LIMITS_IT=1 npx vitest run onchain`. Judges' summary: `onchain/README.md`.
- **Research (Stocklana, same organiser):** the judges asked "could this be a real app people will use?" Xorr (3rd) is nearly our agent pitch, with an SPL allowance and no program; CRESCO (3rd) won with a limits program on devnet. Make claims verifiable: transaction links, a "Verify it yourself" section, both videos. The platform's rules say the deadline is 14 days from launch: confirm.

## Nov 30: Trade screen (Jupiter Perps), local
- `/gameday/trade`; Trade added to the header nav and the phone tab bar.
- **Screen:**
  - SOL / BTC / ETH toggle, live price and 24h change, CoinGecko chart (1H/1D/1W/1M), long/short split read from the pool's custody accounts, Short / Long.
  - Order sheet: amount, $10/$25/$100/Max, 2×–20× boost, "In play" and "Ends at" (≈ liquidation).
  - Position card: tag, P&L, "Cash out $X". An "opening" state shows until the keeper fills.
- **Server, `lib/perps/perps.ts`:** builds `createIncreasePositionMarketRequest` / `createDecreasePositionMarketRequest` from Jupiter's on-chain IDL. Pays in USDC; longs use the asset custody, shorts the USDC custody. Slippage 1%, the swap minimum 0 for longs (as Jupiter's app sends), referral = the program.
- **Routes:** `/api/perps/{markets,chart,positions,open,close}`. Open is geo-blocked like bets; signed transactions go out through `/api/gd/send`.
- **Verified:** mainnet simulation (`PERPS_SIM=1 PERPS_OWNER=<wallet> npx vitest run lib/perps`). Jupiter's program passes its permission and input checks and creates the request's token account for a SOL long, a BTC short and an ETH long, failing only at the USDC transfer (the test wallet holds none). 74–101K CU.
- **Not verified:** a real signed open, keeper fill and cash out. That needs the user's real-money test.

## Nov 30: Sesame Limits live on devnet
- **Deployed** to devnet: program `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq`, IDL account `8KG4o2iuLAXfQ9xPW932upcaPLx8UVEkLwXb9JzWh5C3`.
  - Upgrade authority is the devnet key `DaEtEE…JBr` in `onchain/.keys/` (gitignored), funded by the user from the faucet.
- **Tests:** 9/9 pass on a local validator, run twice.
- **Public proof:** `onchain/devnet-proof.json` and the README table: open, fund, a $5 stake, a $6 stake refused (6003), revoke, a $1 stake refused after the revoke (6001).
- **Agent page:** the "Limits program on Solana" link points at the devnet program (`NEXT_PUBLIC_LIMITS_CLUSTER` defaults to devnet).
- **Mainnet (the user's step):** about 1.4 SOL rent, refundable. Then `AGENT_LIMITS=1` and `NEXT_PUBLIC_LIMITS_CLUSTER=mainnet-beta`. Until then, agent bets on mainnet still run on Swig.
- **Toolchain:** platform-tools v1.52 re-downloaded with resume (the earlier disk cleanup had removed it). The IDL builds on stable Rust with `RUSTUP_TOOLCHAIN=stable` and `resolution = false`.

## Nov 30: For you (RFS #11, "markets related to a fan's interests"), local
- **Ranking:** `lib/gd/rank.ts`, a pure function shaped like X's open For You pipeline (xai-org/x-algorithm).
  - Inputs: what we know about the fan, plus candidates from their circle (followed teams, starred games, people's bets) and beyond it (their leagues and sports, busy games).
  - Filters: finished, thin, held, dismissed, more than 48 h away.
  - Score: a weighted sum, with a dismissed-league penalty, an out-of-circle discount and league repeat decay. Each game appears once, in its strongest row, with its reason.
- **Screen:** `components/gd/ForYouFeed.tsx` on the board after "On your games".
  - Rows: Your teams / Your people / Because you bet, with Busy right now for newcomers.
  - Each card has a × Not interested. "Pick your teams": an inline strip for newcomers, plus a sheet with search.
  - Nothing is suggested once the daily limit is used.
- **Storage:** `lib/gd/teams.ts`, with teams and dismissals on the device (`sesame.teams`, `sesame.notint`).
- **Tests:** `lib/gd/rank.test.ts`, 5 tests covering rows, reasons, filters and ordering. Screenshots: newcomer, two followed teams, picker; light and dark.
- **Not yet:** a team follow on the game page crest, the iOS app, and alerts driven by followed teams.

## Nov 30: live rooms camera relay on
- The user set the Cloudflare Realtime SFU app "sesame" on the `sesame-live` worker, both as encrypted secrets.
- The worker now reports `rtc.relay: true`, with STUN only (no TURN key yet).
- Not yet tested: a host's camera reaching a viewer end to end. That needs a signed-in host going live.
- The worker address is `sesame-live.yosuku.workers.dev` ("yosuku" is the Cloudflare account subdomain); a custom domain would hide it.

## Built during the hackathon (from Dec 1, 2026) — for the submission description

The main track only scores work built during the event. Judging the main track: World, Phoenix, Solflare.

- **Live, with the game as the room** (Dec 1): `/gameday/live` swipe feed of live games; `/gameday/room/<game>` with live hosts as bubbles, every real bet (Jupiter's public fill feed) dropping onto a tug-of-war of the sides' chances, the leader's chance line since kickoff from Polymarket's price history (`lib/gd/chance.ts`, `/api/gd/chance`), swipe-to-copy cards ("Same bet"), a goal moment on real score changes (cash out, share), a final state, go live from the game with the game pre-picked and sign-in folded into the tap.
- **Phoenix perps on Trade** (Dec 2, for Phoenix): venue switch Jupiter | Phoenix (`?venue=phoenix`). Phoenix shows its live order book (14 levels, 1 s), mark price, funding (a year), open interest, max leverage and its own candles. Trading: one-time activation (Phoenix co-signs, `build-register-ixs` / `send-register-ixs`), deposit from the wallet's USDC (Rise SDK `buildDepositIxs`, through Ember), isolated market orders (`/v1/ix/place-isolated-market-order-enhanced`), cash out (reduce-only), move the Phoenix balance back (Rise `buildWithdrawIxs`). Every transaction is simulated server side before the wallet sees it (1.4M compute units: Phoenix's order alone uses ~383k). Blocked for US, CA, GB and NO_TRADE. Code: `lib/perps/phoenix.ts`, `app/api/phoenix/[action]`, `components/gd/Trade.tsx`. SDK `@ellipsis-labs/rise` pinned 0.11.1. Verified by simulation as a real Phoenix trader (order and withdrawal pass); activation and deposit build correctly; no real signed Phoenix trade yet.
- **World ID, only real people go live** (Dec 2; NOT for the judge: the judge "World" is world.xyz, a Solana prediction market, not Worldcoin's World ID. Keep it off unless wanted for its own sake): IDKit 4.6.0 (World ID 4.0, `proofOfHuman`, legacy Orb proofs allowed), request signed server side, proof bound to the wallet (signal = address), verified by World's `/api/v4/verify/{rp_id}`, one human per wallet enforced in our own table `sesame_humans` (World's v4 verify allows nullifier reuse). Going live needs it, on screen and in the live-token route (host role only when verified). The "human" badge shows beside verified people on host bubbles, swipe cards, live rooms, profiles, leaders and People. **Off until set up**: create an app in developer.world.org (mode external, enable World ID 4.0), an action `go-live` (production), then set in Vercel `NEXT_PUBLIC_WORLD_APP_ID` (app_…), `WORLD_RP_ID` (rp_…), and the secret `WORLD_RP_SIGNING_KEY` (the user sets it). Optional: `NEXT_PUBLIC_WORLD_ACTION`, `NEXT_PUBLIC_WORLD_ENV=staging` for the simulator.
- **Continue with Solflare** (Dec 2, for Solflare): first-class button in sign-in, with Solflare's own icon when installed; on a phone without it, opens Sesame inside Solflare's browser (`solflare.com/ul/v1/browse/…`); on a computer, links to get it.
- **mysesame.app** (Dec 2): the custom domain, live worker allows it.
