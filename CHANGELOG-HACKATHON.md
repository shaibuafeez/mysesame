# Built during the hackathon

Solana Perps and Prediction Markets hackathon, 1 to 8 December 2026. Sesame existed before 1 December (last commit before the event: `ae94a68`, 30 Nov 2026, 23:07 WAT). Everything below was built from 1 December on. Times are WAT (UTC+1). "Proof" lists only what was actually checked; anything not yet verified says so.

## 2026-12-01 (Tue)

### Live: the game is the room
- **What:** `/gameday/live`, a full-screen swipe feed of live games (score, people live on the game, money in play, each side's chance). `/gameday/room/<game>`, one screen per game: hosts live on it, every real bet dropping onto a tug-of-war of the sides' chances, the leader's chance line since kickoff with big swings marked, the sides to back, a deck of real bets to swipe (right = same bet, $5), a goal moment on real score changes (worth now, cash out, share), a final state ("<side> won", how it swung). Go live from a game with the game already picked; signing in to the room happens on the Go live tap.
- **Why:** the social layer judges can feel. Built around the game rather than a host, so a room is alive even when nobody streams.
- **Data:** bets from Jupiter Predict's public fill feed; chance history from Polymarket's public price history (`lib/gd/chance.ts`, `/api/gd/chance`), since Jupiter has no history endpoint.
- **Files:** `components/gd/Room.tsx`, `app/gameday/live/page.tsx`, `app/gameday/room/[eventId]/page.tsx`, `lib/gd/chance.ts`, `app/api/gd/chance/route.ts`, `components/gd/Live.tsx` (go-live preselect), `components/gd/Chrome.tsx` (Live tab), `components/gd/Match.tsx` (Live room chip), `components/gd/gd.css`.
- **Proof:** deployed to production (Vercel deployment `sesame-p3fn9aikm`); production chance API returned 115 points per side for a live WTA match; screenshots of the feed, rooms on live tennis and basketball with real history, a finished match, the swipe deck with a real fill ($8.79 at 12¢, now 26¢), and the goal moment.
- **Not verified:** a real goal triggering the moment live (checked with a development-only preview; its "before" figure is made up in that preview only), a real Same bet placed with money, going live with a camera from a room.
- **Commit:** TODO (uncommitted; waiting for Afeez).

## 2026-12-02 (Wed)

### mysesame.app
- **What:** custom domain on Vercel (apex plus www redirect), HTTPS certificate, link previews and the live worker's allowed origins moved to it.
- **Proof:** `https://mysesame.app/gameday` 200, `www` 308 to the apex, live worker answers CORS for `https://mysesame.app`; deployment `sesame-12uwkvzq8`; live worker version `77fac00d`.

### Reliability
- **What:** last good venue data kept for an hour (was 10 minutes), so a rate-limited minute shows the last games instead of an empty board; unexpected errors logged; suspended games ranked after games in play in the live feed.
- **Why:** the production board went empty twice on 2 Dec when the free Jupiter key hit its 60 requests a minute.
- **Proof:** deployed with `sesame-12uwkvzq8`. Root cause (rate limit) seen as a 429 from Jupiter in a fresh run.

### Phoenix perps on Trade (live since the 5 Dec deploy)
- **What:** venue switch Jupiter | Phoenix (`/gameday/trade?venue=phoenix`). Phoenix shows its live order book (14 levels, every second), mark price, funding (a year), open interest, max leverage and its own candles. Trading: one-time activation (Phoenix co-signs), deposit from the wallet's USDC (Rise SDK), isolated market orders (Phoenix's transaction builder), cash out (reduce-only), move the Phoenix balance back. Every transaction is simulated on the server before the wallet sees it. Blocked for the US, Canada, the UK and the other blocked countries.
- **Files:** `lib/perps/phoenix.ts`, `app/api/phoenix/[action]/route.ts`, `components/gd/Trade.tsx`, `components/gd/gd.css`. SDK `@ellipsis-labs/rise` 0.11.1 (pinned).
- **Proof:** all read endpoints answered with live data (SOL, BTC, ETH); an order ($6 BTC long, 3×) and a withdrawal simulated OK as a real Phoenix trader; activation and deposit transactions build (the deposit's simulation fails only for lack of USDC in that test wallet, which shows the instruction is right); screenshots of the venue on desktop and phone and the ticket.
- **Not verified:** a real signed Phoenix trade (needs Afeez's approval and a small amount).

### Continue with Solflare (live since the 5 Dec deploy)
- **What:** a first-class Solflare button in sign-in: Solflare's own icon when installed; on a phone without it, opens Sesame in Solflare's in-app browser; on a computer, links to get it.
- **Files:** `components/gd/Account.tsx`.
- **Proof:** screenshot of the sign-in sheet. **Not verified:** connecting a real Solflare wallet.

### World ID, only real people go live (local, not deployed, switched off)
- **What:** "Verify with World ID" (IDKit 4.6.0, World ID 4.0); the proof is bound to the wallet and checked by World's verifier; one person per account; going live needs it (screen and live-token route); a "human" badge beside verified people.
- **Note:** built for World ID, not for the judge "World", which is world.xyz (a Solana prediction market). Off until a World ID app is configured. Not verified end to end.

### GitHub About
- Repo description and website updated (not a product feature).

## 2026-12-03 (Thu)

### Repository
- **What:** new private repo `shaibuafeez/mysesame` (public at submission). The code as of 30 Nov is one commit dated 30 Nov and labelled "pre-hackathon baseline" (`ed8f726`); every hackathon feature since is its own squash-merged pull request: #1 live rooms, #2 domain and reliability, #3 Solflare, #4 World ID, #5 Phoenix, #6 docs.
- **Proof:** `main` on GitHub matches the working tree file for file; no co-author lines in any commit. The earlier private repo stays as the `legacy` remote.

## 2026-12-04 (Fri)

### Demo mode, no real money (web) (P0-3)
- **What:** "Try with practice money" on the home page (first card and the sign-in card, no sign-in). A "Demo mode, no real money" banner on every screen, the live rooms included. While it is on, any buy opens a practice ticket (live buy price, what it pays) that never reaches a venue or a wallet; practice bets live in this browser only and never mix with real books. The Book page shows practice money, each practice bet next to its game's live score with "Live value, updates with prices", and Cash out (or Collect once settled). `?demo=1` on any link turns it on.
- **Files:** `lib/gd/demo.ts`, `components/gd/Demo.tsx`, `components/gd/Ticket.tsx` (practice ticket in front of the real one), `components/gd/BookView.tsx`, `components/gd/Board.tsx`, `app/gameday/layout.tsx`, `components/gd/gd.css`, `scripts/demo-flow.mjs`.
- **Proof:** `node scripts/demo-flow.mjs` in a fresh headless browser with no wallet: home, try demo, banner, a live tennis match (Monday v Faurel), practice ticket, $10 at 22¢, book shows it next to the live score worth $9.55, cash out, practice money $90.00 to $99.55. Whole flow 3.6 s on the local server. Screenshots of each step.
- **Not verified:** on the deployed site (not deployed yet).

### iPhone: practice mode and first-run story (from the Yosuku app)
- **What:** the iPhone app had no way to bet (sign-in not built), so practice mode makes it work end to end: "Use practice money" from the ticket, a practice ticket at the live price, the "Demo mode, no real money" banner with the practice balance, and a practice book on the Book tab with live scores and cash out. A first-launch story in the style of the Yosuku app (four full-bleed photos, one line each, Skip, "Try with practice money" or "Just look around"), shown once.
- **Files:** `mobile/src/practice.tsx`, `mobile/src/practiceBook.tsx`, `mobile/src/ticket.tsx`, `mobile/app/(tabs)/book.tsx`, `mobile/app/onboarding.tsx`, `mobile/app/_layout.tsx`, `mobile/assets/onboarding/` (photos from the Yosuku app, Afeez's own).
- **Proof:** type check clean; screenshot of the first-run story in the iPhone 17 Pro Max simulator.
- **Not verified:** tapping through practice mode on the phone (the simulator cannot be tapped from here; needs Afeez).

### World replaces Jupiter as the venue (live since the 5 Dec deploy)
- **What:** every game, price, score, bet, book and record now comes from World (world.xyz), one of the judges, a self-custodial prediction market on Solana. Jupiter Predict is gone from the product. One adapter (`lib/gd/venue.ts`) speaks World's metadata and order APIs, so the web app, the iPhone app, the agent and the AI connector all moved at once.
  - Board: World's sports events (NBA, NFL, NHL, college, UFC, Premier League, LaLiga, Serie A, Bundesliga, Ligue 1, MLS and more), capped per league so one league cannot flood it. Soccer draws are their own market.
  - Live scores: World's live feed (sportsdata.io), turned to the right side of each game by its home and away markets. Games not yet started show their kickoff, never a 0:0.
  - Game page: winner markets plus the spread and total ladders. Chance history from World's own price history (no more Polymarket).
  - Bets: World's order API builds the transaction, the person's wallet signs, World's Lander sends it. Bets pay from CASH (World's dollar, what wins are paid in) when the wallet has enough, else from USDC. Cash out sells back to USDC. Wins pay out by themselves, so a won bet shows "Won, paying out" instead of a claim button.
  - Before anything is built, a wallet short of dollars or of SOL for the network fee is told so in plain words ("You have $0.02. Add money to place this bet.").
  - Balance counts USDC plus CASH.
  - Crowd and rooms: World's public fills on the board's busiest games.
  - Top: World has no leaderboard, so Top ranks the people betting on today's games by their own World activity this week (realized profit, money put in, right and wrong calls), and says so on the page.
  - Countries: betting is off everywhere on World's restricted list (the US and its territories, the UK, France, Germany, Italy, Japan, Australia, Singapore, Thailand, Taiwan and the rest), plus South Korea and the sanctioned regions of Ukraine, on the server and in the app. Perps keep their own shorter lists.
- **Why:** World is judging. Sesame is the game-day screen on top of an existing venue, and World is a Solana-native one.
- **Files:** `lib/gd/venue.ts` (World adapter), `lib/gd/jupiter.ts` (old adapter, unused, kept for rollback), `lib/gd/geo.ts`, `lib/gd/chance.ts`, `lib/gd/client.ts`, `lib/gd/book.ts`, `lib/gd/types.ts`, `lib/sol/balance.ts`, `lib/sol/feeKeeper.ts`, `lib/agent/engine.ts`, `lib/agent/mcp.ts`, `app/api/gd/{_shared,quote,cashout,eligibility,balance}`, `app/api/perps/open`, `app/api/phoenix/[action]`, `components/gd/{Match,Room,Leaders,Board,Ticket,Account,Trade,Chrome,Record,ForYou}.tsx`, `mobile/app/(tabs)/leaders.tsx`, terms and privacy, `scripts/world-probe.mjs`, `scripts/demo-flow.mjs` (`--soon`).
- **Proof (local server, real World data):** every `/api/gd` route answered 200 (board, event, scores, crowd, chance, depth, search, topics, trending, record, book, pnl, livebook, leaders with 40 ranked bettors). Unsigned buy and sell transactions build; a sell simulated OK. Screenshots of the board, a game page (Viking v Feyenoord, kickoff shown), a room (76ers v Hawks), a public book, Top and People on a phone. Practice flow in a fresh browser on Bayern Munich v Paderborn: $10 at 85¢, worth $9.82 in the book, cashed out, practice money $90.00 to $99.82, 2.3 s. Type check clean (web and iPhone), 20 unit tests pass.
- **Deployed (2026-12-04, about 17:00 WAT):** `WORLD_API_KEY` added to Vercel production by Afeez. Built as a production deployment without the domain (`sesame-i8ijdptiq`, `dpl_6tMA6cuKNN2dV4TQCn6T5njWTu61`) and checked there first: World's metadata and order APIs both answer from Vercel's European regions (board 152 games, game, crowd, chance, Top, eligibility, and an unsigned sell transaction built by World's order API). Then promoted to mysesame.app. On the live site: `node scripts/demo-flow.mjs https://mysesame.app --soon` passed in a fresh browser (practice $10 on Bayern Munich at 85¢, worth $9.82, cashed out, $90.00 to $99.82, 3.5 s); screenshots of the board, a game page and Top on a phone; terms name World.
- **Not verified:** a real signed World bet (no devnet; needs Afeez's approval and a tiny amount). Buy simulations failed for every public wallet tried, and each of those wallets lacked the dollars or the SOL to pay, so this is not yet proof either way. Live scores during a game (no game was live at the time; first ones tonight from 19:45 UTC). The iPhone app against the new data on a device.
- **Commit:** TODO (deployed from the working tree; commits and PRs waiting for Afeez).

### Categories match World (live since the 5 Dec deploy)
- **What:** World has no esports and no tech markets (its categories are sports, politics, crypto, economics, culture, finance and weather; searches for Counter-Strike, League of Legends, Dota and Valorant return nothing). The Esports and Tech tabs were empty on the live site, so they are gone from the web and iPhone category bars, the footer and the agent's sports; old `/gameday/c/esports` and `/c/tech` links land on the board, and an unknown category is a 404 instead of quietly showing politics. World's titles carry em dashes ("Highest Temperature in Toronto — Dec 4"); every `/api/gd` reply now reads "Toronto, Dec 4", and number ranges read "58 to 59°F". The board's top card says "Biggest game next" when nothing is live (it said "on now" before kickoff).
- **Files:** `components/gd/Cats.tsx`, `components/gd/Chrome.tsx`, `components/gd/Board.tsx`, `app/gameday/c/[cat]/page.tsx`, `app/api/gd/topics/route.ts`, `app/api/gd/_shared.ts`, `lib/gd/venue.ts`, `lib/gd/agent.ts`, `mobile/src/cats.ts`.
- **Proof:** live site before the fix: esports tab "No esports matches are open right now", tech 0 markets. Local after: topics for esports 404, weather titles without dashes, screenshot of the Weather page; type check clean (web and iPhone).

### Phoenix first on Trade (web, local, not deployed)
- **What:** Trade opens on Phoenix (its live order book) instead of Jupiter Perps; Phoenix is listed first, Jupiter Perps one tap away or with `?venue=jupiter`. Page description and README updated.
- **Why:** Phoenix is one of the judges, and its order book is the richer screen.
- **Files:** `components/gd/Trade.tsx`, `app/gameday/trade/page.tsx`, `README.md`.
- **Proof:** local screenshot: Trade opens on Phoenix with SOL price, funding, open interest, chart and order book.

### Trade tab in the phone app (iPhone and Android, local)
- **What:** a sixth tab, Trade, after Agent as on the website. Redesigned the same day after Afeez rejected the first version as a generic exchange template: coin marks for SOL, BTC and ETH; the live Phoenix price as the hero with its change over the chart's range; the chart edge to edge with a live dot and the price in a pill; calm Short and Long buttons right under it; Phoenix's live order book below, built like the website's: a card with Price and Size, six offers to sell and six bids, the mid price and spread between them, and bars for the running depth. Funding and open interest jargon removed from the main screen. Every colour comes from Sesame's theme, the same tokens as the website: ink and paper, ink and card buttons with ink arrows, green and red only for gains and losses and the chart's direction, the coins' own marks. Long and Short open a tray (amount, boost 2× to 20×, what you control, where it ends, Phoenix's fee). The phone has no sign-in yet, so the tray trades practice money at the live price under the "Demo mode, no real money" banner, and open practice trades show with their live value and Cash out. `?demo=1` turns practice on, as on the website. Same Expo code for iPhone and Android.
- **Files:** `mobile/app/(tabs)/trade.tsx`, `mobile/src/perps.tsx`, `mobile/src/practice.tsx` (practice trades), `mobile/src/ticket.tsx` (reusable tray), `mobile/src/tabbar.tsx`, `mobile/src/ui.tsx` (trade icon), `mobile/src/format.ts`, `mobile/app/(tabs)/_layout.tsx`, `mobile/app/_layout.tsx` (development-only switch to skip the first-run story).
- **Proof:** type check clean. iPhone 17 Pro simulator, reading mysesame.app: the tab with live Phoenix data (SOL $64.30); the Long tray with practice on ($10 at 5× = $50, 0.7788 SOL, ends at about $52.64, fee $0.02, matching the website's maths); a practice long placed (balance $100.00 to $89.98) showing its live profit with Cash out. After the redesign: screenshots of the top of the screen, the Long tray ($10 at 5× = $50 of SOL, ends at about $52.96, fee $0.02) and the scrolled screen with the open practice trade and the order book.
- **Not verified:** on an Android device (no Android SDK on this Mac); tapping Cash out on the phone (the simulator cannot be tapped from here). Real trades on the phone wait for sign-in.

## 2026-12-05 (WAT)

### Phone Trade tab rebuilt on Yosuku's trade flow (live since the 5 Dec deploy)
- **What:** at Afeez's direction, the phone Trade tab now follows the trade flow of his earlier Yosuku phone app (`suioverflow/mobile`), in Sesame's own colours. The screen: coin mark, name and "SOL · up to 25× on Phoenix" with a three-coin switcher; the price rolling digit by digit and flashing green or red as Phoenix moves it, with its change over the chart's range; the chart in a card (ink line over a soft green or red area, a dot at the live price, your entry as a dashed line when you hold one); three facts (leverage, fee, open interest); your practice trades (tap one to close it); Phoenix's order book at the bottom; Short and Long floating above the tab bar. The ticket: Long/Short switch, centred amount with +$1/+$5/+$10/+$25, a leverage slider from 1× to the market's maximum, "If SOL rises 5%: +$2.50" and "Closes at a loss at", size and Phoenix's fee, slide to confirm, then a "You're long SOL" receipt. The close tray: what you are up or down, 25%, 50% or all, what you get back, slide to close. Practice trades can now be closed in part.
- **Reused, not new:** the rolling number, the leverage slider and slide to confirm are ported from Afeez's Yosuku app (pre-hackathon code); the layout follows its market screen and trays. New this week: wiring them to Phoenix's live market and order book, practice trades with partial closes, the receipt and close flows for Sesame, and the screen itself.
- **Files:** `mobile/app/(tabs)/trade.tsx`, `mobile/src/perps.tsx`, `mobile/src/practice.tsx`, new `mobile/src/rolling.tsx`, `mobile/src/slider.tsx`, `mobile/src/slide.tsx`, `mobile/src/ui.tsx` (check icon).
- **Proof:** type check clean. iPhone 17 Pro simulator reading mysesame.app, dark and light: the screen (SOL $56.27, down 14.92% over the past day, live from Phoenix), the ticket ($10 at 5×: if SOL rises 5% +$2.50, closes at a loss at $46.12, size $50.00, fee about $0.02 at 0.035%), a placed practice long with its receipt (entry $56.30, practice balance $79.96 to $69.94), the close tray on a practice short (+$6.40, you get back $16.40), and the order book at the bottom.
- **Not verified:** dragging the slider and the slide by hand (the simulator cannot be touched from here; the receipt was checked through a development-only switch that places the trade); an Android device.

### Vermilion accent removed, web and phone (live since the 5 Dec deploy)
- **What:** the vermilion accent is gone from both apps. The demo banner, the demo card, live marks, the go-live and agent buttons, the top leader and text selection now use ink (black in light mode, white in dark). Live rooms sit over video, so their live marks are white. The door logo lost its coloured stripe: the crack now shows the background. The browser icon, the Apple touch icon and the share image use the new logo.
- **Why:** Afeez does not see vermilion as Sesame's colour and asked for it to be removed.
- **Files:** `components/gd/gd.css`, `components/sol/sol.css`, `app/globals.css` (selection colour and one bot link only), `components/gd/Mark.tsx`, `Live.tsx`, `People.tsx`, `Loading.tsx`, `app/icon.svg`, `app/apple-icon.png`, `app/opengraph-image.tsx`, `app/error.tsx`; phone `src/theme.ts` (token removed), `ui.tsx`, `practice.tsx`, `practiceBook.tsx`, `loading.tsx`, `people.tsx`, `perps.tsx`, `ticket.tsx`, `agentui.tsx`, `app/(tabs)/agent.tsx`, `app/(tabs)/leaders.tsx`.
- **Proof:** no vermilion left in either app's code (grep for the token and its hex values). Both apps typecheck. Screenshots checked: website board, demo mode, demo book and People in light and dark; phone book in demo mode, dark only (the simulator did not switch to light).
- **Not changed:** losses still show in the down colour (#FF6B4A dark, #B8442B light). Old unused bot styles in `app/globals.css` still mention vermilion but no Sesame page uses them.

### Footer lists every category and Trade (live since the 5 Dec deploy)
- **What:** the footer's Markets column now uses the same list as the category bar (adds Culture and Weather), and the Sesame column links to Trade.
- **Checked:** World has 0 open Esports or Tech events (asked World's events API by category on 5 Dec), so the 7 categories in the bar are all World offers. The live site still shows empty Esports and Tech tabs until the next deploy.

### Slide to confirm everywhere money moves, web and phone (live since the 5 Dec deploy)
- **What:** a stray tap can no longer place a bet. Every money-moving confirm is now one slide. Website: the bet ticket ("Slide to bet $10", and "Slide to cash out" when selling), the practice ticket, each practice bet in the book, "Cash out everything", opening a perp on Phoenix or Jupiter (green for long, red for short) and cashing out each perp. Phone: the practice bet ticket and each practice bet's cash out, joining the Trade tab, which had it already. Let go before 85% and it springs back with nothing sent; a plain click only nudges the knob; keyboard users press Enter or Space; reduced motion stops the shine. While a bet is signing or filling, the slide gives way to the status ("Approve in Solflare…", "Placing your bet…").
- **Why:** Afeez asked for slide to bet everywhere, as better UX than a button.
- **Files:** new `components/gd/Slide.tsx` (the website twin of `mobile/src/slide.tsx`) and its styles in `gd.css`; `Ticket.tsx`, `Demo.tsx`, `CashOut.tsx`, `Trade.tsx`; phone `src/ticket.tsx`, `src/practiceBook.tsx`.
- **Proof:** headless browser test on the local site, dark and light: a click placed nothing and nudged the knob, a half drag sprang back with nothing placed, a full slide placed a $10 practice bet, and a slide in the book cashed it out (open practice bets 1 to 0). Both apps typecheck and the phone app bundles. Not seen on the phone: the ticket and book slides need a tap, which the simulator can't take from here. Real-money slides were not exercised (no approved real bet yet); they call the same functions the buttons did.

### Esports back, from Jupiter, in the same board, ticket and book as World (live since the 5 Dec deploy)
- **What:** World lists no esports (checked live: 488 sports events, none esports), so esports come from Jupiter Predict, and only esports. A fan sees no venue switch: esports matches sit on the board beside World's games (with an Esports filter in Live now), an Esports tab in the category bar and the footer opens an esports-only board, and a match page has its free broadcast, 12 markets, the chance chart (Polymarket's history) and the same ticket and slide. The book shows the wallet's World and Jupiter bets together; cash out everything builds both venues' transactions in one list; a Jupiter win is collected with one signature. Phone: Esports is back in the category row (its esports screen was already there).
- **How:** `lib/gd/venue.ts` is now a router in front of `worldVenue.ts` (World, unchanged, moved) and `jupiter.ts`. Ids decide the venue (`venueId.ts`: World tickers start "WX", Jupiter's "POLY-"); a sale or claim goes where the wallet holds the position; a Jupiter quote is tagged when built so its signed transaction goes back to Jupiter. World's answer always comes first: Jupiter's part waits at most 2.5 seconds on the board and 4 on the book, then shows its last good copy or simply no esports, never an error. Jupiter's free key allows about 60 calls a minute, so: esports are read once a minute; an empty wallet's Jupiter positions once a minute and a wallet with Jupiter bets every 8 seconds; settled bets are drawn from what the positions reply already says (no read per game), and only games still in play are read in full. `SESAME_ESPORTS=off` hides esports and stops new esports bets, while bets already placed stay visible and cashable. Geo: World's blocked list already covers Jupiter's own (US, South Korea, sanctioned countries), so esports betting is off wherever either venue bars it. All routes run in Europe as before. Leaders, people, records and P&L, suggestions and the agent stay World only.
- **Why:** Afeez: use Jupiter only where World does not offer, for a seamless UX.
- **Files:** `lib/gd/venue.ts` (new router), `lib/gd/worldVenue.ts` (World adapter, moved from `venue.ts`), `lib/gd/venueId.ts`, `lib/gd/venueError.ts`, `lib/gd/jupiter.ts` (esports section; book, for-you and search take their game list as a parameter; light games from positions), `lib/gd/chancePoly.ts` (Polymarket history, restored), `lib/gd/chance.ts`, `components/gd/Board.tsx` (`only` for the Esports tab), `components/gd/Cats.tsx`, `app/gameday/c/[cat]/page.tsx`, `components/gd/Chrome.tsx` ("Markets by World and Jupiter"), `mobile/src/cats.ts`, `.env.example`, `lib/gd/agent.ts` (comment).
- **Proof:** `lib/gd/venue.test.ts`, 17 tests: id routing, board merge and fallbacks (Jupiter down, Jupiter slow, last good copy), World bets never touching Jupiter, esports bets tagged and executed on Jupiter, sells and claims by holding, cash out across both venues, the off switch, geo cover. Full suite 37 passed. Live on the local server: board 166 games including 35 esports (5 live, 25 with a broadcast); a match page with its stream, markets and score; chance history and depth; search "T1" finds the LoL matches; a public wallet's book merged 19 Jupiter bets on 17 games in 2.1 s cold, 4 ms warm; an unsigned sale on that wallet came back tagged for Jupiter with a passing simulation; cash out everything built its claims (10 of 16 bets were skipped as "try again" when the free key hit its minute limit). Headless browser, dark and light: Esports tab current with 11 esports matches and no sports, Esports filter in Live now, a match page, that wallet's book, and a practice bet on Team Spirit v LGD Gaming placed with the slide and cashed out (1 to 0). Not done: no real esports bet (needs Afeez's approval and a tiny amount); not seen on the phone (no simulator here has Expo Go).

### Solflare's own mark on the sign-in button (live since the 5 Dec deploy)
- **What:** the Solflare button in the sign-in sheet ("Continue with Solflare", "Get Solflare" or "Open in Solflare") now carries Solflare's yellow mark, the same whether or not Solflare is installed, in place of a generic wallet glyph.
- **Why:** Afeez asked for the Solflare logo on the button.
- **Files:** `components/gd/Account.tsx` (the mark, drawn inline from the icon Solflare ships in `@solana/wallet-adapter-solflare` 0.6.34; downloaded with Afeez's OK into a scratch folder, only the icon copied).
- **Proof:** headless browser screenshots of the sheet, dark on a computer and light on a phone.

### Every wallet in plain sight on the sign-in sheet (live since the 5 Dec deploy)
- **What:** the "I already use a crypto wallet +" fold is gone. Under email, every other way in is an equal tile, two to a row: Google, Apple, Solflare (its own mark, always shown), then every Solana wallet the browser has, each with its own icon. Errors show under the tiles. The sheet is shorter, so on a phone everything fits without scrolling.
- **Why:** Afeez: the wallet option was hidden, terrible UX.
- **Files:** `components/gd/Account.tsx` (`WalletTiles` replaces `SolflareButton` and `WalletList`), `components/gd/gd.css` (tiles; the old fold and list styles removed).
- **Proof:** headless screenshots, desktop dark and phone light, with no wallet installed and with two test wallets registered through Wallet Standard (tiles: Google, Apple, Get Solflare, Test Wallet A, Test Wallet B). Typecheck passes.

### Phoenix: every market, orders at a price, take profit and stop loss, a live stream (live)
- **What:** the Trade screen on Phoenix now covers all 115 Phoenix markets, not just SOL, BTC and ETH: one button opens a searchable list grouped as Crypto (56), Stocks (52), Commodities (4) and Currencies (3), with each market's own logo, price, 24h change and an "After hours" tag. `?sym=NVDA` deep links. Tap any price in the order book and the ticket opens there ("At a price", long under the market, short over it); "Now" still fills at once. Take profit and stop loss are switches on the ticket with the dollar result at each price, sent in the same transaction as the order. Waiting orders show under "Waiting at your price" with Cancel, and as a dot on their level in the book. Positions show their take profit, stop loss and "ends at" price. Your other Phoenix trades are listed with a tap to open them.
- **How:** builders use Phoenix's own endpoints: `place-isolated-market-order-enhanced` (with `greaterTrigger`/`lessTrigger` for the exits), `place-isolated-limit-order-enhanced` (post-only, so an order at a price never fills by surprise) and `place-isolated-limit-order-with-conditionals`; cancel uses the SDK's `buildCancelOrdersById` and returns the margin of an order that sat alone. Prices snap to each market's tick. The order book and the live price now stream from Phoenix's public WebSocket (`wss://perp-api.phoenix.trade/v1/ws`, the `orderbook` and `markPrice` channels) straight to the browser through one shared socket (`lib/perps/phxLive.ts`, about 60 lines, not the 1.2 MB SDK). Polling is only the fallback.
- **Rate limits, found while testing:** Phoenix allows about one request a second per address, and from this machine it answered 429 to everything for a while. Now the server waits out Phoenix's Retry-After, serves the last good answer meanwhile, and says "Phoenix is busy for a moment" in plain words instead of `rate_limited`. Prices come from one shared stats call instead of one call per market. Public market data (markets, price, book, chart) is cached by Vercel's CDN for 1 to 15 seconds with stale-while-revalidate. Order builders always read the account fresh.
- **Files:** `lib/perps/phoenix.ts`, new `lib/perps/phxLive.ts`, `app/api/phoenix/[action]/route.ts` (`cancel`, `price?syms=`, `open` takes `price`, `tp`, `sl`; CDN headers), `components/gd/Trade.tsx`, `components/gd/gd.css`, `.vercelignore` (now also excludes `.dev.vars`, see below).
- **Proof:** every order shape was simulated against Phoenix's live program as an active trader (no signature, nothing sent): limit long, market long with TP and SL, short at a price with TP and SL, AAPL at 3x with a stop loss after hours. Refusals come back in plain words: a price that would cross, a stop on the wrong side, a stop past where the trade ends. The cool-down was tested with a fake Phoenix: a 429 serves the last prices, no call goes out while cooling, and only a market never read before gets the busy message. Headless browser on mysesame.app, dark desktop and light phone: picker with 115 markets, search "nvda", NVDA chosen, a bid tapped, ticket at that price with both exits; one socket, 131 frames in about 9 seconds, no HTTP book polls. CDN check: MISS, STALE, HIT. Three fresh loads of the Trade screen: book on screen at 2.6, 7.1 and 2.9 seconds; the slow one stalled before the page drew, not on market data. Not done: no real Phoenix order (that comes last, with Afeez's approval); Phoenix positions in Your book; the phone's Trade tab still shows only SOL, BTC and ETH.

### Deploy, 5 Dec, about 20:05 WAT
- **What:** production (mysesame.app) moved to the current working tree: everything above marked "live since the 5 Dec deploy", plus the Phoenix work. Builds `sesame-1vyw36mu7` then `sesame-odknzasqi` (CDN caching), each checked on its own URL before promotion. Not committed to git yet.
- **Security:** a scan of every file the deploy uploads, for every value in `.env.local`, found one: `infra/live-worker/.dev.vars` (the live worker's `LIVE_KEY`) was not in `.vercelignore`. It is now excluded and was not in these uploads. Earlier deploys may have uploaded it: Vercel keeps deployment source private to the team, but rotating `LIVE_KEY` is the safe move.


### Limits v2: the agent's caps, taken as far as World allows (local, not deployed)
- **What:** three things. (1) **Agent wallets, built and tested:** the agent bets from a wallet that belongs to Sesame Limits (no private key exists for it). The agent key can only call `bet`, which calls the venue with the program signing for the wallet, then measures the wallet before and after: stablecoins out must fit the per-bet cap and the daily budget, something must come back for anything that left, token accounts must stay the wallet's with no delegate or close authority, the wallet itself must not change, and at most 0.01 SOL may leave. Only the owner can withdraw. (2) **Proof that World refuses it:** World's swap program checks every other program in a transaction and refuses unless each is on its own list. So no limits program, ours or Swig or any other, can sit inside a World bet. (3) **So the deployed program stays the capped release:** money reaches the agent's pocket only through `spend`, under the per-bet cap and the daily budget, from a vault only the owner can withdraw from. The most the agent can lose for you is the daily budget, even if Sesame's server were taken over. Agent wallets sit behind a build feature that the deploy build leaves out.
- **Why:** Afeez: "for the limits dont be lazy do the most impressive thing". We built the strongest version first, then checked it against World's real program before spending real SOL on a deploy that World would refuse.
- **How the proof works:** `onchain/scripts/world-shield.mjs` asks World to build a real $2 bet, copies every mainnet account it touches onto a local validator (World's programs cloned from mainnet), and simulates the same bet in different company. Mainnet is only read and nothing is sent. Results (market `WXUFCFIGHT-261205GSANLRIL-GSAN`, 5 Dec):
  - passes: alone; as World built it; with System Program or Token-2022 instructions before and after; with a Memo after.
  - refused (World's own error 15999, `InvalidInstructionData`): with an Address Lookup Table instruction after; with a Sesame Limits instruction before; with one after; called from inside Sesame Limits.
  - One limit of the copy: World's market program is built for a newer program format than the local validator runs, so even the passing bets stop there. That stop is the same in every variant.
- **Files:**
  - `onchain/programs/sesame-limits/src/agent.rs` (new): agent wallets.
  - `onchain/programs/sesame-limits/src/lib.rs`: wiring behind `agent-wallet`, errors 6010 to 6019.
  - `onchain/programs/sesame-limits/Cargo.toml`: `agent-wallet` and `test-venue` features.
  - `onchain/programs/mock-venue/` (new, test only): a stand-in venue with eight attack modes.
  - `onchain/tests/agent.test.ts` (new).
  - `onchain/scripts/world-shield.mjs` (new).
  - `lib/agent/limits.ts`: agent wallet instructions and decoding. `limitsRefusal` now counts only this program's own errors, by reading which program failed first.
  - `onchain/README.md`: "Where the limit sits, and why" and "Agent wallets".
  - Stale "Jupiter" comments corrected in `lib/agent/engine.ts` and `lib/agent/limitsWallet.ts`, since the agent bets on World.
- **Proof:**
  - `LIMITS_IT=1 npx vitest run onchain`: 25 passed. That is 9 for the deploy build and 16 for agent wallets: the cap to one millionth of a dollar, the daily budget, sales never capped, and each of the 8 attacks refused with this program's own error, plus revoke, owner-only withdraw and a new agent key.
  - Full suite: 37 passed. Typecheck passes.
  - Deploy build: `target/deploy/sesame_limits.so`, 279,496 bytes. Mainnet rent is 0.72 SOL; the devnet copy holds 0.71.
- **Not done:**
  - Mainnet deploy (needs Afeez's approval: about 1.5 SOL in the wallet during the deploy, about 0.73 SOL kept as rent).
  - The allowed and refused mainnet transactions.
  - Setting `AGENT_LIMITS=1` and `NEXT_PUBLIC_LIMITS_CLUSTER=mainnet-beta` on Vercel.

### Odds and money instead of cents, across the website (local, not deployed)
- **What:** every number a bettor taps or holds now reads the way sportsbooks write it.
  - **Prices become decimal odds:** a 62¢ price shows as 1.61.
  - **Held bets read as money:** "Staked $10 at 2.44 · returns $24.39 if right" and "Cash out $13.41", not "Avg. price 41¢" and "Sell at 55¢".
  - **A football game's three winner markets read as a sportsbook's Match result:** Monaco 1.88, Draw 2.61, Angers 9.76.
  - **Their other sides read as Double chance:** "Not Angers" is Monaco or draw, "No draw" is Monaco or Angers, "Not Monaco" is Draw or Angers.
  - **Two-sided games** show one Who wins row.
  - **The bet slip** shows the odds, "Returns if right" and the exact return from the quote after fees.
  - **The agent** reads and speaks odds: "Back Barcelona at 2.50 or better", "@ 2.1", "when the odds reach 3". It still understands "under 40¢".
  - Bars and charts that show who is favoured keep the chance in %. No "¢" is left on the website.
- **Why:** Afeez, looking at the match screen: "i seee these numbers i am confused". Non-crypto bettors know odds, stakes, returns and cash out, not prices per share.
- **How:** one formatter (`oddsText` in `lib/gd/odds.ts`, re-exported as `odds`) replaces `cents` everywhere, so the compiler listed every screen still showing cents. New `cashOutUsd` and `betLine` in `lib/gd/client.ts`. The odds on a button come from its buy price (1 ÷ price, before fees), the same number the slip shows.
- **Files:**
  - Match screen: `components/gd/Match.tsx` (`ResultCard`, odds buttons, held bets).
  - Bet slip: `components/gd/Ticket.tsx`.
  - Board and side pills: `components/gd/Board.tsx`, `components/gd/parts.tsx`.
  - Book and record: `BookView.tsx` ("Staked"), `Record.tsx` ("Bet placed", "Cashed out").
  - Live, watch and room: `Live.tsx`, `Watch.tsx`, `Room.tsx`.
  - Feeds and suggestions: `Crowd.tsx`, `People.tsx`, `ForYou.tsx`.
  - Markets: `Depth.tsx`, `Topics.tsx`.
  - Demo mode and cash out: `Demo.tsx`, `CashOut.tsx`.
  - Agent: `Agent.tsx`, `lib/gd/agent.ts` (`targetPrice`, `oddsWord`), `lib/agent/engine.ts`, `lib/agent/mcp.ts`, `app/api/gd/agent/[action]/route.ts`, `app/gameday/agent/preview/Preview.tsx`.
  - Copy: terms ("Odds and risk"), question and category page descriptions.
  - Styles: `components/gd/gd.css` (`.gd-result`).
  - Also fixed: the round "open the game" arrow on the board was white on white in dark mode.
- **Proof:**
  - Typecheck passes. Full suite: 38 passed, including the new `lib/gd/agent.test.ts`, which covers 12 phrasings: odds, cents and amounts that must not read as odds.
  - Headless browser on the local server, dark desktop and light and dark phone:
    - Monaco v Angers shows Match result and Double chance. Phone labels wrap instead of cutting off.
    - Tapping Monaco opens a slip with "Your bet · odds 1.88" and "Returns if right, about $9.39" on $5.
    - A real World bettor's public book and board cards show "Staked", "Odds 21.02", "Returns if right" and staked to cash out.
- **Deployed** 5 Dec, about 22:15 WAT: `sesame-e20gsr7tw`, promoted to mysesame.app. The live match page serves Match result and Double chance, with no "¢".
- **Phone app, same change (local, in the working tree):**
  - The phone uses the website's own odds formatter (`lib/gd/odds.ts`, through `mobile/src/format.ts`), so a price reads the same on both.
  - **Game screen:** a Match result and Double chance card, odds on every button, and "Few offers right now" in place of a thin price.
  - **Bet slip:** "Your bet · odds X" and "Returns if right". A No side opened from a link uses World's own wording, "No draw".
  - **Book:** "Staked" and "Returns if right"; each leg reads staked to cash out.
  - **Practice book:** "Staked $10.00 at 2.86".
  - **Elsewhere:** the Live strip, watch bar, questions and People feed show odds, and the agent says "at 2.50 or better".
  - Proof: phone typecheck passes and no "¢" is left in `mobile/app` or `mobile/src`. Checked by eye in the iOS simulator, in dark mode:
    - game screen and slip on Monaco v Angers;
    - practice book with a test practice bet;
    - Live home.
  - Not seen by eye: the People "Top" feed and the agent tab. Both compile.

### Bitcoin up or down: a live card for World's 5 minute, 15 minute and 1 hour rounds
- **Deployed 5 Dec, about 23:10 WAT:** `sesame-i0wykiwfm` (dpl_GqKpxQm8fwWuYpjDqFsifG3yMrog), promoted to mysesame.app. Checked on the live domain in a fresh headless browser: the card, live odds, and a slip reading "Bitcoin up, ends 23:10".
- **Label fix, deployed 5 Dec, about 23:27 WAT:** `sesame-cjw7nsurh` (dpl_BsBcFEek6rC23PvnoEiH4YKKoedE), promoted to mysesame.app. On a phone the "To beat" label could sit on top of the price line. It now looks for a clear spot on the dashed line: by the final minute first, then the clear spot nearest the finish, on either side, and it stays put while that spot is clear (`lib/charts/liveChart.ts`). Checked live on a phone width for the 5 minute, 15 minute and 1 hour rounds.
- **What:** a live Bitcoin card at the top of Crypto (`/gameday/c/crypto`). World runs back-to-back Bitcoin rounds: Up wins if Chainlink's 60-second average price at the close is at least the one at the open. Sesame used to hide them.
  - **The card shows:**
    - the live price;
    - how far above or below the price to beat it is ("Right on the price to beat" inside $26);
    - a countdown;
    - Up and Down odds that open the normal bet slip ("Bitcoin up, ends 23:00");
    - the last 10 results.
  - **The chart is a race to a finish line.** It runs from the round's open to a chequered flag at its close. The line and its fill turn green above the price to beat and red below it, and the final minute is shaded.
  - **Bets close for the last minute.** That minute is the one Chainlink averages for the result. The card says so and shows the running average of that minute.
  - **It rolls to the next round by itself.** A "Last round: Up/Down" chip shows for two minutes after a round ends.
- **Why:** Afeez asked, "what about bitcoin 5 15mis markets". World lists 60 live crypto up or down rounds at a time (Bitcoin, Ethereum, Solana, XRP, Hyperliquid), and `lib/gd/worldVenue.ts` was filtering all of them out.
- **Live price, and why it is lined up:**
  - World settles on Chainlink's BTC/USD 60-second average, which has no public feed. Pyth's public Hermes now answers 401. The live line therefore uses **Phoenix's BTC stream**: public, no key, about 17 prices a second, already used by the Trade screen.
  - Measured at two round opens (21:40 and 21:45 UTC, 5 Dec), Phoenix's mark sat $33 to $56 above World's price to beat, and its 60-second average sat $66 to $69 above. Drawn raw, a round that is level would look $66 up.
  - So each round is drawn on its own scale: the price to beat minus Phoenix's average over the minute before the open.
  - **Backtest on 22 finished rounds** (17 of 5 minutes, 5 of 15 minutes, 20:20 to 21:40 UTC): the lined-up price called the winner correctly in 22 of 22. The median gap to Chainlink's close was $15.72, and the largest was $36.69.
  - The footer says "Live price from Phoenix. Result from Chainlink."
- **Also fixed on the way:**
  - **Names:** round bets read "Bitcoin up, 5 min" and "Bitcoin down, 5 min" everywhere (book, feed, slip, practice). Before, the down side would have read "Not BTC price up in next 5 mins?" (`upDownSide` in `lib/gd/rounds.ts`).
  - **Demo mode:** practice bets outside games (questions as well as rounds) now get a price and a result from the new `/api/gd/markets/[id]`. Before, they looked themselves up as games and never valued, because the event endpoint answers "not a game".
- **Files:**
  - New: `components/gd/Rounds.tsx`, `lib/gd/rounds.ts`, `lib/gd/rounds.test.ts`, `app/api/gd/rounds/route.ts`, `app/api/gd/markets/[id]/route.ts`.
  - World data: `lib/gd/worldVenue.ts` (`rounds()`, `eventMarkets()`, Up and Down labels), `lib/perps/phoenix.ts` (`phxMinutes`).
  - Chart: `lib/charts/liveChart.ts` (`setWindow`: a fixed round window with a finish line, a shaded last minute, and each side of the line in its own colour).
  - Screens: `components/gd/Topics.tsx` (card on Crypto), `components/gd/Ticket.tsx` and `components/gd/Demo.tsx` (side labels), `lib/gd/demo.ts`, `lib/gd/client.ts`, `lib/gd/types.ts`, `components/gd/gd.css`.
- **Proof:**
  - Typecheck and lint are clean. Tests: 41 passed, including the new round tests.
  - Headless browser on the local server, dark desktop and light phone, plus light desktop on the 1 hour round:
    - a live round with odds (Up 3.24 / Down 1.41);
    - the final minute with "Bets closed" and "Averaging about $43,570";
    - the bet slip "Bitcoin up, ends 23:00 · odds 5.29".
  - Demo mode: the practice slip and a practice bet valued live in the practice book ("Staked $5.00 at 8.91 · Worth now $5.39").
  - World's quote path accepts a round market and stops at "You have $0.00" for an empty wallet.
- **Not done:** no real-money bet placed on a round. Not in the phone app.

### Going live, watching, and People, rebuilt camera first (local, not deployed, 6 Dec, WAT)

- **What:**
  - **Go live is one screen and one button.** `/gameday/live/go` opens your camera at once, on a full-screen stage on phones.
    - Pick what you are on: a live game, or Bitcoin's 5 minute rounds, which are always open. Then press the white shutter.
    - Signing in happens on the way. The wallet message now reads "Sign in to Sesame" (the server accepts the old wording too).
  - **On air:**
    - over the picture: LIVE with a timer, the faces and count of who is watching, cheers, and the last chat lines;
    - on the edge: mic, camera and flip buttons;
    - End takes two taps;
    - beside the picture: the game or the round, the bet slip, and your bets as they land, which everyone watching sees.
  - **Ended:** live for, most watching at once, cheers, and the bets placed. All of them come from the room's own data. Then "Go live again" or "Done".
  - **Watching (`/gameday/live/[key]`):**
    - the same stage, with the streamer's name and Follow over the picture;
    - a cheer button that sends hearts up;
    - "Tap for sound" (browsers only autoplay muted video, and the old screen tried to autoplay with sound);
    - the streamer's bets with "Same bet" and "Bet against" while that market is still open;
    - with the camera off, the stage shows the streamer's drawn face on sand.
  - **Drawn faces:** every bettor is a drawn person from their wallet address (Notionists by Zoish, CC0, via DiceBear 9.4.3, loaded on first use). The same wallet always gets the same face.
  - **Live tab:**
    - a camera button on every live game opens go live with that game picked;
    - when people are streaming, a first card shows them as picture cards;
    - when nobody is, a last card says so, with the way to go live;
    - the sides show odds instead of percentages (the bar, the goal moment, and the game chart header).
  - **People:**
    - removed the explainer text;
    - fixed the Go live button, which had no visible text in either theme;
    - "Who to follow" shows this week's best as picture cards with their real profit and a Follow button.
- **Why:** Afeez said going live was "terrible" and that it could not be found. He asked for the ease of use, art style and social layer of the Yosuku app (his own). No fake people, numbers or activity were brought over.
- **Files:**
  - New: `components/gd/GoLive.tsx`.
  - Changed:
    - `components/gd/Live.tsx` (the old form and room removed);
    - `components/gd/Room.tsx`, `components/gd/People.tsx`, `components/gd/Character.tsx`, `components/gd/Rounds.tsx` (it can sit inside a stream);
    - `components/gd/gd.css`;
    - `app/gameday/live/go/page.tsx`, `app/gameday/live/[key]/page.tsx`;
    - `lib/gd/agent.ts`, `lib/agent/auth.ts`;
    - `components/sol/Wallet.tsx`: a development-only stand-in wallet for headless tests. It is skipped in production builds and cannot sign.
  - `package.json` adds `@dicebear/notionists`.
- **Proof (local only):**
  - Two headless browsers against the local app and a local live worker, with test wallets made for the run and never funded:
    1. The streamer pressed Go live.
    2. The room appeared in the lobby.
    3. A viewer joined, chatted and cheered.
    4. The streamer saw the count, faces, cheer and chat bubble.
    5. The streamer ended.
    6. The summary showed 1 min, 1 most watching, 1 cheer, 0 bets.
  - A stand-in bet, sent on the local worker only, appeared on the viewer's screen. "Same bet" opened the slip as "Bitcoin up, 5 min · Same as … · Their odds 2.44".
  - Typecheck and lint are clean. Tests: 41 passed.
- **Not verified:**
  - Video between two browsers: the local worker has no relay keys, so viewers saw the face fallback.
  - A real bet placed while live.
  - The phone app.
- **Known gap:** the live worker does not check a streamer's bet signature on-chain before showing it. A streamer could announce a bet they never placed.

### The footer on every page (local, not deployed, 7 Dec, WAT)

- **What:** the footer notices (18+, where Sesame is not available, bet only what you can afford to lose) now also sit at the end of the full-screen views: the Live feed, a game room, and going live.
- **Why:** Afeez asked for the footer to show on every page.
- **Files:** `components/gd/Chrome.tsx` (`Footer` takes `over`), `components/gd/Room.tsx`, `components/gd/GoLive.tsx`, `components/gd/gd.css`.
- **Proof (local only):** a headless check found a visible footer on `/gameday`, the category pages, live, live/go, a room, agent, book, trade, people, leaders and terms, at phone and laptop width.

### Pick your teams on the first visit (local, not deployed, 7 Dec, WAT)

- **What:**
  - **A first-visit screen on the board:** "Pick your teams", with the teams playing this week grouped by league.
    - Sport tabs and a search.
    - A red dot on teams playing right now.
    - Skip is always one tap.
  - **Picking:** tap a crest and it lifts and gets a ring. A copy of it arcs into the tray at the bottom, and the button turns from "Skip" to "Show my games".
  - **Landing:** "Show my games" lands on For you, where "Your teams" now lists those teams' games.
  - **Where picks are kept:** in the same list the existing "Your teams" sheet edits, on this device, with no sign-in. The screen shows once per device. `?welcome=1` opens it again, for a demo.
  - **"Your teams" row change:** it now shows a followed team's next game up to a week ahead, not only games in the next 48 hours, so every pick has a game to show.
- **Why:** this fills the empty first screen in Kyle Samani's game-day request. A new fan has no bets yet, so the screen starts from the teams they care about. Afeez asked for it after seeing a rival with a similar first-time setup.
- **Files:**
  - New: `components/gd/Welcome.tsx`.
  - Changed: `components/gd/Board.tsx` (mounts it), `lib/gd/rank.ts`, `lib/gd/rank.test.ts`, `components/gd/gd.css`.
- **Proof (local only):**
  - Headless Chrome at phone and laptop size: the screen opens on a fresh browser and four picks are saved to `sesame.teams`. "Show my games" closes it, lands on For you, and lists the picked teams' games with "You follow …". It stays closed after a reload.
  - `lib/gd/rank.test.ts`: 6 of 6 pass, including a new case (a followed team's next game shows when it is days away, and only that one).
  - `tsc` clean. ESLint shows no errors in the changed files.
- **Known gaps:**
  - One esports badge ("Without a Roof") is white on transparent, so it is invisible on the white disc.
  - Not built in the phone app yet.

### Deploy, 7 Dec, about 04:15 WAT

- **Commits:** `c2a314d` (pick your teams, going live rebuilt, People, footer) and `f1812a6` (fix), on `feat/world-odds-bitcoin-rounds`. Both are on mysesame.app.
- **The fix:** after the first deploy the go-live page was black on phones in newer Chrome. The phone layout kept the desktop's `place-items: center`, which newer browsers apply to blocks too, so the camera stage had no width. Fixed and redeployed within minutes.
- **Checked on mysesame.app with headless Chrome:**
  - On a fresh phone-size browser, the team picker opens, saves four picks, and lands on "Your teams".
  - The go-live stage shows the camera at phone and laptop width.
  - People shows "Who to follow" with real weekly profit.
  - `/gameday`, `/gameday/live`, `/gameday/live/go`, `/gameday/people` and `/gameday/room` all answer 200.
- **Not checked yet:** going live with a real wallet sign-in, and video between two devices.

### Real team badges on World's games (live, `d41883c`, 7 Dec, WAT)

- **What:**
  - World sends a placeholder picture for every team (a ball or a football on the team colour). Now every World team gets its real badge: from ESPN's public logo server for NBA, NFL and NHL, and from Polymarket's public team list for soccer and college.
  - The same badges show everywhere a World team appears: the board, game pages, the picker and the book.
  - The ESPN helpers moved out of the Jupiter adapter into a shared `lib/gd/crests.ts`.
- **How teams are matched:**
  - By name, ignoring club words ("FC", "SSC", ...).
  - A short alias list covers English against local names (Bayern Munich and FC Bayern München).
  - College schools match a school-and-nickname entry ("Denver" to "Denver Pioneers"). Other schools with the same first word ("Kansas State", "Alabama A&M") are never taken.
  - A team with no match keeps World's picture.
- **Why:** Afeez asked why the club logos were not used.
- **Also fixed: blank squares on esports rows.** A game row's square picture was a sport photo or a broadcast frame. Esports has no stock photos, and Kick lets no other site show its frames, so those rows had an empty square. They now show the game's own mark on its blurred art, the same fallback the big cards already used. A broadcast frame that fails to load falls back the same way.
- **Files:** new `lib/gd/crests.ts`; changed `lib/gd/worldVenue.ts`, `lib/gd/jupiter.ts` and `components/gd/parts.tsx`.
- **Proof (local):**
  - The board's 240 teams went from 151 World placeholders to 154 Polymarket badges plus 86 ESPN logos, with 0 placeholders left.
  - Every soccer and college match was listed and checked by name: Illinois is Fighting Illini, Minnesota is Golden Gophers, and Texas A&M-Corpus Christi is the Southland school.
  - Tests: 42 pass. `tsc` clean.

### Topic pages you can read at a glance (live, `a67186b`, 7 Dec, WAT)

- **Why:** Afeez said the Politics, Economy and other topic pages were "confusing and hard to understand", then "no logo?". Every card had the same green chart picture, because World sends one stock picture per category. Answers were in a jumbled order ("Above 6.0%, Above 6.5%, Above 4.5%"), used order book numbers ("Above $119,999.99", "25 bps increase"), and cards had no buttons, so nothing said how to bet.
- **What:**
  - **Real pictures:** each question is looked up once a day in Polymarket's public search and matched by its words. Rare words count for more, so a Las Vegas weather question never gets Chengdu's picture. Answers that are names get their own picture: candidates' faces, company logos, film posters. Questions with no close match show the category's own mark instead of World's stock picture.
  - **Cards that say how to bet:**
    - A yes or no question shows its chance big, with Yes and No buttons and their odds.
    - A question with many answers shows its likeliest three, each with a Yes button and its odds.
    - Each button opens the bet slip on that answer. The rest of the card opens the question.
    - All cards are the same size now. Before, the first two were wider than the rest.
  - **Plain answers:**
    - Levels read low to high.
    - Order book edges are rounded: "Above $120,000", "27,500 to 28,000".
    - The Fed's "25 bps increase" reads "Up 0.25%".
    - Analyst shorthand is dropped from titles: "(CPI YoY)", "(U3)".
  - **Fixed:**
    - A question with one answer left open out of many said "chance of yes" without saying yes to what. It now shows that answer's name.
    - The answer list on a question page showed the buy price as the chance (98%), while the card and the top of the page showed the chance (97%). All three now show the same number.
- **Files:**
  - New: `lib/gd/qart.ts`, `lib/gd/tidy.ts`, `lib/gd/tidy.test.ts`.
  - Changed: `lib/gd/worldVenue.ts`, `lib/gd/types.ts`, `components/gd/Topics.tsx`, `components/gd/Loading.tsx`, `components/gd/gd.css`.
- **Proof (local):**
  - Headless Chrome screenshots of Economy, Politics, Finance, Culture and Weather at laptop and phone size, light and dark, and of the Fed and Republican nominee question pages.
  - Tapping "Yes 4.70" on Marco Rubio's row opened the bet slip on "Marco Rubio win" at odds 4.70.
  - Tests: 49 pass. `tsc` clean.

### What a judge sees in the first minute (local, not deployed, 7 Dec, WAT)

- **Why:** a side-by-side with World on the same match (Sevilla v Malaga) found the first screens let Sesame down. Prices matched World's. These did not:
  - Top showed three people at $0 with "no results yet" on the podium.
  - Following was blank for anyone who follows nobody.
  - The Sports board led with a live Dota 2 game while a football game was hours away.
- **What:**
  - **Top** ranks by volume by default. People with a settled bet rank above people with none, so nobody without a result reaches the podium.
  - **Following:**
    - Says "You're not following anyone yet" with a way to Top.
    - "Who to follow" shows the busiest people with a settled bet when nobody is in profit. Before, it hid.
    - The People tab opens on Top until you follow someone.
  - **The Sports board:** with no sports live, the biggest sports game of the next twelve hours leads, ahead of live esports. The team chips list sports teams before esports teams. Today it leads with Sevilla v Malaga at 21:00.
  - **How a match settles:** under Match result on football games: "Decided after 90 minutes plus stoppage time. Extra time and penalties don't count."
  - **The price you get:** the confirm step already showed World's real quote (what you pay, fees, the lowest odds accepted, the real return). It now also shows the average odds of the fill, so a 1.46 button that fills at 1.41 says 1.41 before you sign.
  - Cut an explainer line from The crowd.
- **Files:** `components/gd/Leaders.tsx`, `components/gd/People.tsx`, `components/gd/Chrome.tsx`, `lib/gd/peopleClient.ts`, `components/gd/Board.tsx`, `lib/gd/rank.ts`, `components/gd/Match.tsx`, `components/gd/Ticket.tsx`, `components/gd/Crowd.tsx`, `components/gd/gd.css`.
- **Proof (local):**
  - Headless Chrome at phone size. Top's number 1 is a real bettor at $399 traded, 3-7. Following shows the empty state and "Who to follow". The board leads with Sevilla v Malaga. The Villa v PSG game page shows the settle line.
  - Tests: 49 pass. `tsc` clean.

### Deploy, 7 Dec, about 10:40 WAT

- **Commit:** `d41883c` (real team badges, esports row pictures), on mysesame.app.
- **Checked on mysesame.app:**
  - The live board's 240 teams show 154 Polymarket badges and 86 ESPN logos, with no World placeholders.
  - Esports rows under "Your teams" show the game's mark or the stream frame.
  - The team picker shows the real crests and still saves picks and lands on "Your teams".

### Two phone bugs on the board (live, `1efa924`, 7 Dec, WAT)

- **Sign-in card:** the card under the big game showed only a large Sesame logo. Its "Sign in to bet", "Try with practice money" and "See someone's live bets" buttons were hidden under that logo, because the phone layout hid the photo but not the logo layer. Fixed: the card now shows its buttons.
- **"Biggest game on now":**
  - It now prefers a sports game when one is live. Before, it always picked an esports match, because Polymarket's esports volume is far larger than World's.
  - On phones, the esports game mark no longer covers the team names.
- **Files:** `components/gd/gd.css`, `components/gd/Board.tsx`.
- **Proof:** phone screenshots before and after (headless Chrome, 390 px wide).

### A calmer board, and Live rebuilt (live, `a67186b`, 7 Dec, WAT)

- **Why:** Afeez said the site felt like "a lot going on" and asked whether betting and the sections were intuitive. Then: "the live screen is stupid". A walk through on a phone with no wallet found:
  - about 20 places to go before a game;
  - the same three buttons offered three times;
  - two number styles for one price;
  - rows that did not look like bets;
  - a Live tab showing one blurred card when only one game was on.
- **What:**
  - **Fewer ways in:**
    - The intro card is gone; the big live game is the first thing on the board.
    - Header and phone tabs are Board/Today, Live, Book, People and More. More holds Trade (Phoenix) and Agent.
    - The category row keeps every market (Sports, Esports, Politics, Crypto, Economy, Culture, Finance, Weather). Afeez asked to keep them in view.
  - **One number style:** the odds bar on the board and on the game page shows odds (2.37), the same number as the side's button and the ticket. The bar's widths are still the chances.
  - **Rows look like bets:**
    - On a phone, each side's odds sit at the end of its line.
    - The × on every For you row is gone.
    - For you rows had been taking the record card's padding and two columns through a shared class name. They have their own class now.
  - **Practice money where people decide to bet:** a signed-out bet slip shows "Try with practice money" under "Sign in to bet". The practice slip starts at $5, the same as the real one.
  - **Live, rebuilt:**
    - A normal page: "Live" with how many games are on, and Go live.
    - The people streaming, when anyone is.
    - A card per live game: picture, league and period, score, odds buttons that open the bet slip on that side, who is betting, and "Watch together" into the room.
    - "Starting soon" when fewer than three games are on.
    - The full-screen room is unchanged.
- **Files:**
  - New: `components/gd/LivePage.tsx`, `components/gd/More.tsx`.
  - Changed: `components/gd/Chrome.tsx`, `components/gd/Cats.tsx`, `components/gd/Board.tsx`, `app/gameday/page.tsx`, `app/gameday/live/page.tsx`, `components/gd/parts.tsx`, `components/gd/Match.tsx`, `components/gd/ForYouFeed.tsx`, `components/gd/Ticket.tsx`, `components/gd/Demo.tsx`, `components/gd/gd.css`.
- **Proof (local):**
  - Headless Chrome screenshots at phone and laptop size: board, both More menus, Live, a game page, and the signed-out slip with practice money.
  - Tests: 42 pass. `tsc` clean.

### Deploy, 7 Dec, about 13:50 WAT
- `a67186b` to mysesame.app: a calmer board, Live rebuilt, and the topic pages.
- Checked on the live site: Board, Live, Politics and Economy load. The topics API returns candidates' faces on the 2028 nominee questions. The Live page showed 7 games on.

### Submission files (local, not committed, 7 Dec, WAT)
- **What:**
  - `HACKATHON.md` (new): what we built this week, every item linked to its commit, measured from the pre-hackathon baseline `ed8f726`.
  - `README.md`: opens with the request we answer. The live links are now mysesame.app, plus the practice money link. The limits are described as they are: Swig's allowance on mainnet, Sesame Limits on devnet. Adds why the cap sits before the bet, and the new Live, Topics and Practice money rows.
  - `.env.example`: 13 settings the code reads were missing (agent storage, Sesame Limits, live rooms, World ID, Jupiter rate). Names and comments only, no values.
- **Secret scan of the full history (15 commits):** no private keys, API keys, tokens, database URLs or keypair files were ever committed. The long base58 strings are the public devnet transaction links in the README. `scripts/set-live-secrets.sh` holds a Cloudflare Realtime app id, which is an identifier; its token is read from the clipboard and never written down.

### A shorter footer on phones, and "No offers" (local, not deployed, 7 Dec, WAT)
- **Footer:** on a phone it was taller than a screen: three link columns repeating the tab bar and the category row, with the notices hidden under the tab bar. Now it is the mark, Terms, Privacy and Your limits on one line, then the copyright and the 18+ and country notices, clear of the tab bar. It is about 300 px tall, where it was longer than a screen. Laptops keep the full footer.
- **No offers:** a side nobody is offering showed a dead button with a dash ("No  -"). It now says "No offers", on topic cards and question pages.
- **Files:** `components/gd/Chrome.tsx`, `components/gd/Topics.tsx`, `components/gd/gd.css`.

### The social layer, in plain sight (local, not deployed, 7 Dec, WAT)
- **Why:** Afeez: "I can't even see the social layer, it is almost non existent." It was built but buried: the People tab was blank for new visitors, the live tape sat at the bottom of the board, and nothing let you act on someone's bet without three taps. Research on Rebet, Fliff, Sharpz and MetaMask's social trading (Dec 2026) points at the same pattern: a feed of real bets, one tap to copy or bet against, and a visible record.
- **What:**
  - **People betting now**, a row of cards near the top of the board: who, how much, on what, at what odds, with **Same bet** and **Bet against**. It replaces the "Live bets" list that sat at the bottom.
  - **People opens on a feed** of every bet landing on today's games, with Everyone and Following once you follow someone. The tabs are Feed and Top.
  - **Same bet and Bet against on every row of The crowd** on game pages.
  - **Perps, shared:** anyone's open Phoenix positions are public on chain. They show on a person's profile and as "Open trades" on People and Trade, each with **Same trade** and **Other side**. Those open the Trade ticket on that market, side and boost; nothing is sent until you slide. New route `/api/gd/perpsof`.
  - **"Your book" is now "My bets"** on the website, the phone app and the docs. The address `/gameday/book` is unchanged.
- **Honest limits:** every card is a real fill or a real position. None of today's 14 busiest bettors holds a Phoenix position, so "Open trades" is hidden today and its cards have not been seen with real data.
- **Files:** new `components/gd/Social.tsx`, `app/api/gd/perpsof/route.ts`. Changed `Board.tsx`, `People.tsx`, `Crowd.tsx`, `Chrome.tsx`, `Trade.tsx`, `BookView.tsx`, `lib/gd/peopleClient.ts`, `lib/gd/types.ts`, `gd.css`, and the phone app's tab and book screens.
- **Proof (local):** headless Chrome at phone size. The board shows the row with real bets seconds old. Tapping "Same bet" on Zesty Beaver's Fiorentina bet opened the slip on "Fiorentina win" with "Same as Zesty Beaver, their odds 1.69". Tests: 49 pass. `tsc` clean.

### People becomes Feed, as posts (local, not deployed, 7 Dec, WAT)
- **Why:** Afeez asked for the People tab to be the Feed, in the style of a social post. He also said the people cards looked too much like Yosuku's, and did not like the scorecards that replaced them.
- **What:**
  - **The tab is Feed** in the header, the phone tab bar and the footer. The address is unchanged.
  - **Each bet is a post:** face, name, time, Follow, and one sentence ("Backed Venezia to beat Sassuolo."). Under it the game is embedded: both badges, the score or kickoff, the stake, their odds, the odds now (green or red by which way it moved) and what it returns. Then Same bet, Bet against and a copy-link button.
  - **Crowd posts:** when three or more different people back the same side inside half an hour, one post says so with their faces and the total. It is made from the same real fills, never invented.
  - Several fills by one person on one side count as one post.
  - **Who to follow is a plain list** beside the feed on a laptop and under it on a phone: face, name, one line on their week, their latest bet, Follow. Only people with at least one right call this week.
  - **The cards on the board** ("People betting now") lead with the team badge, the odds they got and the odds now, with a wash of the team's colour.
- **Files:** `components/gd/Social.tsx`, `components/gd/People.tsx`, `components/gd/Chrome.tsx`, `components/gd/Leaders.tsx`, `components/gd/gd.css`.
- **Proof (local):** headless Chrome at phone and laptop size. The feed showed real posts minutes old, including "3 people backed Venezia in the last half hour, $62.99 between them." `tsc` clean.
- **Second pass on the posts (7 Dec, evening):** Afeez asked for better after seeing the first version, which read like a table in a grey box. Now one timeline with hairlines between posts, as X and Robinhood Social do it. Each post is a sentence with the money and odds in it ("$31.74 on Sevilla to beat Malaga at 1.41."), then the game as its picture: a photo of the sport, the league, kickoff or live score, both badges with the backed side underlined, and how the bet stands now ("Down 3%, now 1.46"). Actions are quiet: Same bet with the odds now, Bet against, copy link. Follow is a word on the name line.

### Deploy, 7 Dec, about 18:25 WAT
- `d32aed2` (merged to `main` as `6f8fadb`, pull request #7) to mysesame.app: the Feed, "My bets", the first-minute fixes, the shorter footers.
- Checked on the live site at phone size:
  - The phone tabs read Tonight, Live, My bets, Feed, More.
  - The Feed showed 12 real posts, the newest 37 seconds old, including "4 people ... All backed Sevilla in the last half hour."
  - Tapping "Same bet" on Proud Newt's post opened the slip on "Sevilla win" at 1.46 with "Same as Proud Newt, their odds 1.41".
  - The board leads with Sevilla v Malaga and shows "People betting now".
- Seen: right after a deploy the Feed is empty for under a minute, until the server has listened for new bets. On a first visit the posts take about ten seconds to appear.

### The agent's score rule, a public replay, and honest status pages (local, not committed, 7 Dec, WAT)
- **Why:** an outside review brief asked for the agent to be the centre of the submission, shown working without an account, with every claim tied to evidence. Reading the code for it turned up a real gap: the Agent page's example, "Back Arsenal if they go a goal behind", was not supported. The parser dropped the condition and would have placed the bet at the current odds.
- **What:**
  - **The score rule is real:** "if they go behind", with an optional minute limit and minimum odds, for football. One function decides (`lib/gd/rule.ts`), and the agent engine now goes through it. A condition the agent does not know is refused, never dropped.
  - **A public replay on the Agent page:** a made-up match, labelled "Replay. Simulated events, no real funds." Three examples: it bets, the odds are too low, the budget is used. Each minute runs the real rule check and shows the reason.
  - **The same replay for AI apps:** a `replay_rule` tool on the connector. It reads nothing about the owner and writes nothing.
  - **A way in from the board** for people with no agent: "An agent that bets for you, inside limits you set. Watch a replay."
  - **The Feed says where its bets come from:** World's public markets, from anyone on any app, not only Sesame's users.
  - **New pages in `docs/`:** implementation status, verification, hackathon scope, submission text and a demo script.
- **Not done, and said so in the docs:** no real score-triggered bet has been placed. No durable idempotency key, no reconciliation after a timeout, no partial-fill tracking. Revoke is not on the Agent page.
- **Proof (local):** 72 tests pass (23 new). `tsc` clean. The three replay examples ran in headless Chrome and ended as expected.

### Deploy, 8 Dec, about 00:05 WAT
- `2bc0b14` (merged to `main` as `d461836`, pull request #8) to mysesame.app: the agent's score rule, the replay, the connector's replay tool, the docs.
- Checked on the live site at phone size: the replay's three examples ended as expected ("Bet placed in the replay: $5 at odds 2.60", "Odds are 2.60. The rule wants 3.00 or better", "Today's $20 budget is used. $0 left"). The board shows the way in to the replay. The Feed shows 12 posts and says where its bets come from.

### A README and submission a judge can check, person or AI (local, not committed, 8 Dec, WAT)
- **Why:** Afeez pointed out that judges may use AI agents. Write-ups from teams that built AI judges say the same things matter as for people: a rubric applied per criterion, claims checked against the code, and no overstated traction.
- **What:**
  - **README rewritten** around the judging question. It opens with the user and the problem, gives five steps to try with no account and what each should show, maps each judging criterion to our answer and the file or command that proves it, and has a table of what is real, simulated or devnet. A "for reviewers" table says where each claim lives in the code.
  - **Six new screenshots** from the live site (board, agent replay, feed, game, topics, practice slip), replacing the old design.
  - **`HACKATHON.md`** now lists the agent work and the feed.
  - **`docs/hackathon-submission.md`** is paste-ready: name, one line, a short description of 252 characters, links and the full description.
  - **`public/llms.txt`:** a plain summary of what Sesame is and what is real, simulated or devnet, for readers that do not run scripts.
  - **The replay is in the Agent page's first HTML,** so it reads without scripts. Before, a plain fetch of the page saw only the title.
- **No hidden text and no instructions to a reviewer anywhere.** The README says so.
- **Checked:**
  - Every relative link and image in the README and the docs points at a file that exists; every in-page anchor matches a heading.
  - `LIMITS_IT=1 npx vitest run onchain`: 25 passed, 1 skipped, on a local validator, 8 Dec 00:15 WAT.
  - `npx vitest run`: 72 passed. `tsc` clean.
  - The live site answers ChatGPT's and Claude's browsing agents with a normal page.

### Launch film (8 Dec, WAT, not committed)
- **What:** a 21.5 second film, 1920x1080 at 60 frames a second, music only, readable on mute. It follows one bet from start to finish: minute 24 and a goal down, the rule, the bet placed once, the two refusals with their reasons, the budget on Solana (a real refused devnet transaction), the name.
- **Everything from the product is a real capture** of the live replay at mysesame.app/gameday/agent: 31 frames of it running, the rule card, the bet line and the two reason lines. The film keeps "Replay from mysesame.app. Simulated match, no real money." on screen while they show.
- **Studied first:** two 20 second launch films Afeez sent (a fomo film by Buffet Designs and Allophone's Grok Bot film). Both are music only, three to six words a beat, with almost no cuts.
- **Sound:** synthesised, nothing sampled or licensed. Seven buses, one reverb, the pad and bass ducked under the kick, a mono low end, and a true-peak limiter. Measured: -14.1 LUFS, 6.2 LU range, -1.1 dBTP, no clicks, 1.2 dB lost in mono.
- **Files:** `film/` (Remotion 4.0.520, the version already working on this machine): `src/Film.tsx`, `music/score.py`, `music/master.py`, `public/cap/`. The render is at `~/Downloads/sesame-launch/sesame-launch.mp4`.
- **Not checked:** nobody has listened to it. The sound was checked by measurement and a spectrogram only.
- **Recut after feedback (8 Dec):** Afeez rejected the first cut (dark, dim, green, unlike the references) and then a red-glow version ("the pink glow makes it look terrible"), and asked for real screens. The current cut, `sesame-launch-v4.mp4`, is 25 s on a flat off-white ground with no glow, small calm type, and the door mark as a character that lands, blinks and speaks in chat bubbles. The phone shows five real captures of the live site: a Champions League game page, the agent replay running, the board, the feed and a "Same bet" slip. Red appears only as the light in the door and on one word. Sound re-timed: -14.6 LUFS, -1.0 dBTP.
- **Motion pass and a slimmer replay (8 Dec, about 03:30 WAT):**
  - The replay card in the app went from about 120 words to 41: a scoreboard, the rule as four chips, four progress bars with one word, one status line, Play and a budget meter. Afeez: "this screen doesn't follow our rule and has too many writings". Local, not deployed. 72 tests pass.
  - The film, `sesame-launch-v6.mp4`: the door now jumps between scenes, stretches along its path, leans into sideways moves, squashes on landing and bumps when it speaks. The phone rises with a little overshoot and comes into focus. Each real screen scrolls, a tap lands on "Same bet", the budget numbers count up, and the end card opens out of the door. Sound: a soft thump on each landing, a click on the tap. -14.5 LUFS, -1.1 dBTP.


### Bet from X (8 Dec, about 04:45 WAT, local, not committed, not switched on)
- **Why:** the build list's P2-1. A fan posts a bet at Sesame's X account and their own agent takes it, inside the same limits as everything else.
- **What:**
  - **Link X** on the agent's Connect page: the person approves on X, and that X account is tied to their agent. One X account, one agent. Unlink any time.
  - **A reader that runs every minute** (`app/api/x/poll`, a private Vercel schedule). It reads new posts at the relay account and hands each to `handleMention` (`lib/x/relay.ts`).
  - **Same path as a bet typed in Sesame.** The post's words go through `parseAsk`, so the per-bet cap, the daily budget and the sports list apply. It adds a waiting bet marked "From X"; the agent engine places it. It never moves money itself.
  - **Safety:** no model reads the post, only the strict parser. A post reaches only the agent of the linked person who wrote it. Each post is claimed before anything happens, so it is acted on once. Posts older than 15 minutes and reposts are ignored. Six X bets an hour per person.
  - **It answers on X:** "Set. ..." with the bet in words, or the reason it was refused.
- **Files:** `lib/x/` (`relay.ts`, `run.ts`, `api.ts`, `kv.ts`, `config.ts`, `relay.test.ts`), `app/api/x/` (`callback`, `relay-auth`, `poll`), two new agent actions (`x-connect`, `x-disconnect`), the X row in `components/gd/Agent.tsx`, `vercel.json`, `.env.example`.
- **Checked:** 10 tests with made-up posts (a bet, a repeat, a stranger, over the cap, an unknown condition, "send all my money", old posts, reposts, no game, the hourly cap). 82 app tests pass, `tsc` clean. The X row seen in the dev preview, light and dark, phone size.
- **Not checked, and not claimable yet:** nothing has touched X. No real post, no real sign-in, no real bet. It needs an X developer app (keys in `.env.example`) and the acceptance test from the build list: one real X bet with its post URL and transaction signature.

### Bet cards on X (8 Dec, about 07:30 WAT, local, not committed, not switched on)
- **What:** a card is one game and one side, posted on X as a link (`mysesame.app/x/<id>`). People bet by commenting under the post: "yes $5" backs the card's side, "no $5" takes the other side. Each bet comes from the commenter's own agent, inside their own limits.
  - **Make a card** from a game's agent sheet ("Post a card on X", one button per team). It opens X with the post ready to send.
  - **The card's picture** (what X shows under the post) is drawn live: the teams, the side, the odds right now, and how to bet. The link opens the card's page with the odds and a count of bets made from comments.
  - **Reading comments:** only a short "yes" or "no" with at most one amount is a bet. A question, a "not", or a sentence is talk and gets no answer. With no amount, it is the smallest bet ($5), never the most the limit allows.
  - **Games that can end in a draw** have "yes" only, because "no" would not name one side.
  - Only the card's maker can put it up, and only their first post counts.
- **Files:** `lib/x/card.ts`, `lib/x/cards.ts`, `app/x/[id]/` (page, picture, two font files cut from the app's display font), the `x-card` action, the button in `components/gd/Agent.tsx`.
- **Checked:** 8 more tests (18 for X, 90 app tests in all), `tsc` clean. The picture and page rendered locally from two real games with live odds.
- **Not checked:** nothing has touched X. The team badges on the picture are the venue's stock ones, not the real club badges the board uses.

### Test: can a World bet be paid straight from the owner's wallet with an approval? No. (8 Dec, about 08:00 WAT)
- **Why:** to see whether the move step before each agent bet could be skipped.
- **How:** `onchain/scripts/world-delegate.mjs` runs World's real betting program on a local copy of mainnet (mainnet is only read). The same bet, built by World for the agent's key, three ways: paid from the agent's own balance; from an owner's balance that has approved the agent; from a stranger's balance with no approval.
- **Result (market `WXUCL-26DEC082000MCITBARC-BARC`):** the agent's own balance reaches World's market program. Both swapped balances are refused inside World's program with the same error (`InvalidInstructionData`, 15999), approved or not. World only takes the stake from the signer's own balance, so the move step stays.

### A proof page for judges (8 Dec, about 08:45 WAT, local, not committed)
- **Why:** Afeez asked for a stats page for judges. Sesame has no visitor counts, so the page shows only what can be checked.
- **What:** `/gameday/proof`. Four counts read from Sesame's own agent records when the page loads (agent bets placed, dollars staked in them, bets stopped by a limit, agents turned on), then every agent bet with its Solana transaction, newest first, then the five public devnet transactions of Sesame Limits (two refused). A zero shows as a zero. The page says it does not count visitors or bets signed with a person's own wallet.
- **Files:** `app/gameday/proof/page.tsx`, `lib/gd/proof.ts`, `everyAgent()` in `lib/agent/store.ts`, styles in `gd.css`.
- **Checked:** renders locally at phone size, light. Local records are empty, so every count read 0 there. The live counts are not known until it is deployed.

### Rehearsal of Sesame Limits on a copy of mainnet (8 Dec, about 08:50 WAT, local, not committed)
- **Why:** Afeez wants to be sure the contract works before paying for a mainnet deploy.
- **How:** `onchain/tests/mainnet-copy.test.ts`. The built program (`target/deploy/sesame_limits.so`) runs on a local validator holding the real USDC mint copied from mainnet. One agent's whole life is played with the instructions the app builds. Mainnet is only read; no real money moves. Run: `MAINNET_COPY=1 npx vitest run onchain/tests/mainnet-copy.test.ts`.
- **Result: 10 of 10 passed.**
  - Setup in one owner-signed transaction: $20 a day, $5 a bet, $40 in the vault.
  - $5 stake paid to the pocket; $6 refused (`OverPerBetCap`).
  - After $20 in a day, the next $1 refused (`OverDailyBudget`) with $20 still in the vault.
  - A stranger refused (`NotTheAgent`); a stake to another balance refused (`NotThePocket`); the owner cannot use the agent's path.
  - Only the owner can withdraw, and only to themselves. Only the owner can change limits.
  - Cancel returns the vault to the owner; the next stake is refused (`Revoked`).
  - Every dollar counted at the end: owner $70 + pocket $30 = the $100 started with.
- **Found:** an allowance cannot be opened in CASH, World's own dollar token (it is a Token-2022 token and the vault uses the classic token program). The vault stays in USDC, which World accepts for a bet and converts in the same transaction.
- **Not covered:** a real World bet from the pocket after the stake (World's market program does not run on a local validator), and nobody outside has reviewed the contract.

### Devnet upgrade attempt: the networks no longer accept this program format (8 Dec, about 08:00 WAT)
- **What was tried:** upgrading Sesame Limits on devnet to the current build, as the free step before any mainnet deploy.
- **Result: refused by the network**, with "Detected sbpf_version required by the executable which are not enabled".
- **Cause, by test:** the old bytes devnet accepted before were also refused when deployed as a throwaway program. So the network changed, not the code. Devnet, testnet and mainnet all report Agave 4.5.0-rc.1; this machine's toolchain is 3.1.11. Builds in formats v0, v1 and v2 were all refused. Format v3 does not build with this toolchain.
- **State now:** the program on devnet is still the older build and still runs (its space grew by 10,240 bytes, nothing else changed). The failed attempts' test SOL was recovered. Nothing is on mainnet.
- **Also found:** the public devnet proof in the README is for that older build (275,888 bytes), not the build on disk (279,496 bytes).
- **Next:** a toolchain that builds format v3, then devnet, then the same bytes to mainnet. A mainnet deploy today with this toolchain would have failed.

### Sesame Limits rebuilt in the format the networks now take, and proven again on devnet (8 Dec, about 08:15 WAT)
- **Why:** devnet refused the old build. The networks' own switches say why: devnet turned off new deploys in program formats v0, v1 and v2 (SIMD-0500, active from slot 528,768,000). Mainnet has not turned that off yet.
- **What:** the program is rebuilt in format v3 with the official build tools v1.58 (`cargo build-sbf --arch v3 --tools-version v1.58`). Same source, no code change. 241,576 bytes, sha256 `4093eb173a656ff3935883e68f7a59c2a5c64202352f18de870e17f69396c042`. The old v0 builds are kept in `onchain/target/deploy-v0/`.
- **Checked, all on the v3 build:**
  - 25 contract tests pass on a 4.5 local validator.
  - The 10-step rehearsal with the real USDC mint passes.
  - A validator started with mainnet's feature switches accepts the v3 build (and the v0 build).
  - Devnet upgraded: transaction `4iXBa2hv9kDhA76sEEhceyjs6MTJMmS21zGXjTvNaEVxMTBQbhE6MgqPQfBFfGrC5wHwp4awHA8SrzeFrcVkZAZG`. The bytes on devnet match the file, byte for byte.
  - The public proof rerun against it: open `3sDUaCpc…`, stake allowed `4vxVu12h…`, $6 refused `4rCKqNsM…` (6003), revoke `4rgYo7tv…`, stake after revoke refused `2R1HWBKz…` (6001). Full signatures in `onchain/devnet-proof.json`; the README and the proof page now link these.
- **Tools added on this machine, side by side:** Agave 4.5.0-rc.1 in `~/.local/share/solana-4x` (the default 3.1.11 is untouched). Deploys of v3 need this newer tool; the old one refuses the file.
- **Mistakes of mine to note:** I said mainnet would have refused the old build; it would not have. Three failed attempts to compile a newer builder filled the disk; Afeez cleared them by hand.

### The app's own limits code run against the real program (8 Dec, about 11:00 WAT)
- **Why:** the earlier tests built their own transactions. Nothing had run the functions the website and the agent engine really call (`lib/agent/limitsWallet.ts`).
- **What:** `onchain/tests/app-path.test.ts`. It calls the app's setup, stake, add money, change limits, withdraw, revoke and setup-again, signs the person's part unchanged as a wallet would, on a local validator with the real USDC mint and the v3 program file.
- **Result: 9 of 9.** $5 staked, $6 refused (per-bet cap), the daily budget refuses with money still in the vault, the engine reads each refusal in its own words, revoke returns the vault, a new setup after a revoke works and the old agent stays refused, and all $100 is accounted for.
- **Run:** `MAINNET_COPY=1 npx vitest run onchain/tests/app-path.test.ts`
- **Still only testable on mainnet:** a World bet paid from the pocket after a stake.

### Sesame Limits is on Solana mainnet (8 Dec, about 11:20 WAT)
- **What:** the tested v3 build deployed to mainnet, on Afeez's word, from a new deploy wallet he funded.
- **Program:** `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq` (https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq)
- **Deploy transaction:** `5dw7bTrQZwTxAkPmVNuNx86qcZDnTJhnfkf31XadDU2UDiH4qxSRGRKq43Y17tV38KTo2cJBPDPu5tGxR5oYtQEo`
- **Proof it is the tested file:** the bytes read back from mainnet equal the local file, sha256 `4093eb173a656ff3935883e68f7a59c2a5c64202352f18de870e17f69396c042`, the same bytes as on devnet.
- **Upgrade key:** the deploy wallet `CXNMvjtvEJvavPYZV5YwDZ4m3u9XCqjmT68FdYrR8tK1` (key file in `onchain/.keys/`, not in git).
- **Not done yet:** no mainnet stake or refusal, no World bet from the pocket, and the website still uses the Swig path until `AGENT_LIMITS=1` is set. Nothing on the site may say "enforced on Solana" for this program until the first real stake and refusal are on record.

### Fixes from a review of the live site (8 Dec, about 12:30 WAT)
- **Agent page said "devnet".** The label fell back to devnet when no setting was given. The program is on mainnet now, so the fallback is mainnet. `components/gd/Agent.tsx`
- **Feed, Top and the sample bets were empty in the morning.** Cause, measured: the feed only read World games that were live or within 6 hours, and at 11:00 WAT none were, while tonight's Champions League games had bets minutes old. It now fills up with the busiest games of the next two days. Locally: feed 0 to 60 bets, Top 0 to 38 people, and the sample wallet has 4 open bets on 4 games. `lib/gd/worldVenue.ts` (`readTape`)
- **Phone board.** The three odds buttons share the row and stack the name over the odds, so none is cut off; the hero is shorter so the odds row clears the floating bar on a first look (checked at 390 by 844). `components/gd/parts.tsx`, `gd.css`
- **Trade:** the "Up to 25x" line is gone from the header. **Footer:** "Markets by World, Jupiter and Phoenix". **Top:** no win-rate table; Volume first, then Profit.
- **Connect AI app, signed out:** one button, "Turn on your agent".
- **Unknown pages** under /gameday now return a true 404 (they returned 200). `proxy.ts`. **/sitemap.xml** exists. `app/sitemap.ts`
- **Team name spelling:** "PCIFIC" is put right to "PACIFIC" when the venue sends it. `lib/gd/jupiter.ts`
- **Checked:** 90 app tests pass, type check clean, pages checked locally at phone width. Not yet deployed.

### First transactions through Sesame Limits on mainnet (8 Dec, about 12:35 WAT)
- **What:** an allowance opened on mainnet with real USDC as its token ($20 a day, $5 a bet), then a $6 stake that the program refused. No USDC moved; the deploy wallet paid fees and account rent (0.0045 SOL).
- **Open the allowance, accepted:** https://explorer.solana.com/tx/mXeSFx7K1JXe5RLh3aZAgJR6BeZwEDVoHT7NKPN1jDQ1RDkBeNAMkX9HHdoZtjU79Tpe5cUds97BhjmEabAvkvg
- **$6 stake, refused with `OverPerBetCap` (6003):** https://explorer.solana.com/tx/42sduM8PYG8wRXbihbzB24NhGfUcCz3TvSkKRQFBgtxNbi39FHQMP3BMPbg8bTR43Gm7hdUhRqr7DJVFmKX2AE7c
- **Script:** `onchain/tests/mainnet-proof.test.ts`; results in `onchain/mainnet-proof.json`.
- **Not done yet:** an allowed stake, a revoke and a refusal after it. Those move $5 of real USDC, so Afeez runs that part.

### Sesame Limits pays and refuses real USDC on mainnet (8 Dec, about 14:00 WAT)
- **What:** the rest of the mainnet proof, run by Afeez. He swapped 1 SOL for 59.88 USDC in the deploy wallet (`onchain/scripts/swap-sol-usdc.mjs`), then ran the stake part of `onchain/tests/mainnet-proof.test.ts`.
- **Put $5 in the vault:** https://explorer.solana.com/tx/2kTpMg5TWG4SFL4w4Ti2ShrudHfMUwdARrs7sBA6t5vKWAJMpg7w4Nn5rtwN6MWZqPFzpqkjMUhtr6fbwyQhMYHJ
- **$5 stake, allowed, paid to the pocket:** https://explorer.solana.com/tx/2LifRyQfS62uWmuw9LVp64GpoEqkv563oxpAMyN3G47uuUhoWX4oqBWt2gLoDk5Gg1uXL1eXQuGGDtrJcgBFCQWh
- **Revoke:** https://explorer.solana.com/tx/4up9bPqBpttLmuSmwwAcoTQqurToLJYrVfV8bc9t9WrC15aRibnurLHspd8aufb1ZEK1WKVyFPN9vJrCSGX2W4Z
- **$1 stake after the revoke, refused with `Revoked` (6001):** https://explorer.solana.com/tx/4Ter3RaG8CXsHfme4E2gLMdtcXMv9ZY4Hqqvht5tXYWH7iZuQ9sBFyPNmuTUvMZsqWJNzwXWGecc1FVhG1UXHmYJ
- **The $5 sent back from the pocket to the owner:** https://explorer.solana.com/tx/3D7kyKzJc3BdXV9QEgAEM2HHorJzkwHk5P5YfAyEhoVZVK57A3i3UGtZAFww9TwLG4nWZqRJ5PXr2nvgDrxiK8To
- **Checked after:** the wallet holds 59.879846 USDC, the same as before the run.
- **Shown:** README, `onchain/README.md` and the proof page now list the six mainnet transactions.
- **What this is not:** a bet by an agent on the site. It is a scripted run from the deploy wallet. Site agents still use Swig until `AGENT_LIMITS=1` is set, and a World bet paid from the pocket after a stake is still untested.

### New agents on the site use Sesame Limits (8 Dec, about 14:10 WAT)
- **What:** on Afeez's word, `AGENT_LIMITS=1` set in Vercel production and the site redeployed. New agent setups now build a Sesame Limits allowance instead of a Swig wallet. Agents set up earlier are unchanged.
- **Also live:** the proof page lists the six mainnet transactions. Commit `a340309`.
- **Not proven:** nobody has set up an agent on the live site since the switch, and a World bet paid from the pocket after a stake has never been run on mainnet. The first live setup is the test.

### Second review of the live site, and a calmer phone layout (8 Dec, about 16:30 WAT)
- **Proof page showed four zeros** under "Real bets, with receipts." With no agent bets on record it now shows only the Sesame Limits transactions, under "The limit, on Solana." The counts come back when there is a bet to count.
- **404 page was blank.** The address the proxy sent unknown pages to did not exist. It now shows "Nothing here." and a link back to the board. `app/gameday/not-found-page/page.tsx`
- **No win-rate numbers.** Top and Who to follow show bets placed and volume, not right-and-wrong counts.
- **Wording:** "Payout if right", "Payout if all are right", "Pick a side to see the payout."
- **Terms** says "only you can withdraw".
- **Phone hero:** a long team name wraps to two lines in its odds button instead of being cut.
- **Game page:** Match result and Double chance without the rule sentence ("90 minutes" sits by the heading); double chance reads "X or draw / No draw / Y or draw"; The crowd is one sorted row per side.
- **Feed:** shorter lines ("$27.64 on Barcelona at 1.95"), smaller text; Who to follow is a name and one line.
- **Phones, everywhere:** section headings 22px (were 28px) and tighter, even gaps.
- **Esports tab sometimes empty:** a server with no saved copy gave Jupiter 2.5s and a fresh read measured 2.9s. It now waits up to 7s. Likely cause; the empty tab was not reproduced.
- **Checked:** 90 tests pass, type check clean, production build passes, changed screens looked at on a 390px screen from that build.
- **Not changed:** the floating bar on phones still sits over content while scrolling, by design; every page ends with room below it. Connect AI app stays one button.

## 8 Dec 2026, 22:00 WAT. A short link to demo mode

- `mysesame.app/demo` now opens the board in demo mode: real games and odds, pretend money, no sign-in. It is the demo link in the submission. Why: the link was entered in the form before the page existed.
- Proof: `curl -I https://mysesame.app/demo` answers 307 to `/gameday?demo=1` (checked 22:02 WAT). File: `proxy.ts`.

## 8 Dec 2026, 22:30 WAT. A demo page with the walkthrough video

- `mysesame.app/demo` is now a page: the walkthrough video (https://youtu.be/7iibXYnNpiM) with a large play button and a Play again button, four real phone screens of the app, the $5 allowed and $6 refused mainnet transactions, the program id, and a button into demo mode. It replaces the redirect added at 22:00. Why: one link that shows the product and lets a judge try it.
- Proof: desktop and phone-width screenshots of the live page after the deploy (22:26 WAT). Playing the video was not tested by us. Files: `app/demo/`, `public/demo/`, `proxy.ts`.

## 10 Dec 2026, 15:20 WAT. Geist on the site, and new cards for bets from X (after submissions closed)

- The whole site now uses the Geist typeface. Proof: the live demo page and Agent page load `geist_variable` and were looked at on a desktop screen after the deploy. Phone width was not checked. Files: `app/layout.tsx`, `app/fonts/`, `components/gd/gd.css`, `app/demo/demo.css`.
- The bet card picture (`/x/<id>`) is redrawn in white and black with the red door and both team crests. Proof: three real games rendered locally. Not yet seen inside a real post on X. File: `app/x/[id]/opengraph-image.tsx`.
- When a bet from X is set, Sesame's reply now ends with a link to a slip made for that person (`/x/s/<id>`): their X name, the side, the stake, the odds it waits for, what that would pay, and their daily limit. Refusals stay words only. If the slip cannot be saved, the reply is still sent in words. Proof: 20 tests pass (`npx vitest run lib/x`), two slips rendered locally. Not proven: no real bet from X has been made yet, so no real reply with a slip exists. Files: `lib/x/relay.ts`, `lib/x/run.ts`, `lib/x/card.ts`, `lib/x/cards.ts`, `app/x/s/`.
- Deployed to production, not committed.

## 2026-12-13 (Sun), after submissions closed

Not part of the scored week. Listed so the record is complete.

### Practice cards on X
- **What:** a card on X can now be a practice card. Anyone comments "yes $5" under it, with no Sesame account and no wallet, and bets practice money at the live odds. Each X account starts with $100 of practice money. Sesame replies with a card made for that person. Finished games settle practice bets from the market's own result. Someone who links their X account in Sesame sees the balance and the bets on the agent page.
- **Why:** bets from X needed a funded agent, so almost nobody could join in.
- **Limits of it:** practice money is never real money and cannot be turned into any. A practice comment cannot place a real bet. Six practice bets an hour per X account.
- **Files:** `lib/x/play.ts`, `lib/x/relay.ts`, `lib/x/run.ts`, `lib/x/card.ts`, `lib/x/api.ts`, `app/x/[id]/`, `app/x/s/[id]/`, `components/gd/Agent.tsx`.
- **Proof:** 22 tests pass (`npx vitest run lib/x`). No practice comment has been made on X yet, so the full path is not proven.

### Cards and slips
- **What:** new card picture in white and black with Geist, the time its odds were read printed on it, and a slip picture for each bet set from X.
- **Proof:** rendered locally and in production. Not yet seen inside a real X post.

### Site
- **What:** Geist across the site at lighter weights; calmer bet cards with a light blue price; clearer glass; a new Go live button; the board, the public bets and trending are kept at Vercel's edge for a few seconds.
- **Measured (13 Dec, from Lagos, curl):** board data 1.1 to 1.6 s before, 0.57 to 0.67 s after. The after runs used compression and the before runs did not, so part of the gain is the measurement.
- **Fix:** Go live spun forever because the live key was missing in production and different on the room server. Both now match. Going on air with video is not yet tested.

## 2026-12-14 (Mon), after submissions closed

### Phone screens in the app film's design
- **What:** on phones, the board opens on "Your calls, live with friends." when signed out, and on "Your night" (worth now, gain since placed, a line from World's price history, crests where this device saw a goal) when there are bets. Games show as quiet cards with your bet, its worth, Pays if right and Cash out. New glass tab bar with a round Live button. Game page with crests, big score and a chance chart. Bet tray with the amount centred between minus and plus. The Agent's limits on one light blue card (daily limit, each bet, stop after losses) with "Only you can withdraw". Smaller sign-in heading.
- **Files:** `components/gd/Night.tsx` (new), `Board.tsx`, `Chrome.tsx`, `Match.tsx`, `Ticket.tsx`, `Agent.tsx`, `gd.css`, `.vercelignore` (the film folder stays local).
- **Proof:** type check clean, 97 tests pass, checked at 390 px on a production build and then on mysesame.app after deploying. Not checked with a signed-in wallet. No live football was on, so goal marks on the line are untested with real goals.
- **Then, on request:** the phone board's games went back to photo cards. The night's big game leads as a tall photo with the crests facing each other, live games are photo cards with the odds or your bet in glass, and later games scroll sideways as tall cards. Live esports show their broadcast frame where the stream allows it.
- **Not changed:** the Live tab and rooms, the lower board sections, desktop layout.

## 2026-12-15 (Tue), after submissions closed

### First visit, practice mode, and the fixes from the review list
- **First impression:** the "Pick your teams" sheet no longer opens on arrival. A headline ("Live sports, real odds. Every bet settled on Solana.") with "Try practice mode" and "Sign in" leads the board when signed out. After a visitor's first tap, scroll or key, a small dismissible card offers team picking; "Not now" is remembered.
- **Practice vs real:** the practice bar shows a "Practice" badge on the balance, kept apart from Sign in. My bets puts practice bets under their own heading with a "Practice" tag on each card, then real bets. Someone else's public bets sit in a section marked "read only. Not yours.", each card tagged "Their bet".
- **Bet value after placing:** checked against the board and the game data: the drop is the spread (buy price against sell price), not a pricing bug. A practice card now shows the price paid, the cash-out value, and "Cash-out value includes the spread" when it is under the stake. The practice ticket now refuses thin books ("Few offers right now"), as the real ticket does; those books are where a $5 bet could show as about $2 at once.
- **404:** unknown addresses showed an empty page. They now show "Nothing here." with links to live games and practice mode, inside and outside /gameday.
- **Watching a stream:** the player shows "Loading the stream" while it starts. "Stream unavailable" appears only if it fails or has not loaded after 25 seconds, with the live score and the score changes seen while watching. There is no play-by-play feed to show. Twitch's own ads and pre-roll still play.
- **Times:** one helper (`lib/gd/time.ts`) writes every time and date, in the reader's timezone, after the page loads. The same game showed different times on different screens.
- **Phones:** jumps to a section (the Agent replay) stop below the header and above the tab bar plus the home indicator. Agent toasts sit above the tab bar.
- **Speed:** sign-in (Privy, about 2.2 MB of scripts) now loads only for a saved session or when someone reaches for Sign in. Game data is kept at Vercel's edge for 2 seconds. The board page waits at most 1.2 s for data on the server, then shows skeletons.
- **Measured (local production builds of 9398770 and of this work, same machine; phone with 4x CPU slowdown, 150 ms latency, 9 Mbps; medians of 4 cold loads):** load event, before then after: board 6.1 s to 5.0 s, Agent 2.5 s to 1.3 s, My bets 2.8 s to 1.3 s, Live 2.7 s to 1.3 s, Trade 4.0 s to 1.3 s, Feed 1.1 s both. Scripts downloaded per page: 2.9 to 4.0 MB before, 0.8 to 1.3 MB after. Phone board LCP did not change (2.64 s and 2.65 s, medians of 8). The edge cache for game data and the shorter server wait were added after this measurement and are not measured.
- **Files:** `components/gd/Welcome.tsx`, `Board.tsx`, `Demo.tsx`, `BookView.tsx`, `NotFound.tsx` (new), `Watch.tsx`, `Account.tsx`, `gd.css`, `components/sol/Privy.tsx`, `lib/gd/time.ts` (new), `lib/gd/client.ts`, the screens that print times, `app/not-found.tsx`, `app/gameday/not-found.tsx`, `app/gameday/page.tsx`, `app/api/gd/event/[id]/route.ts`.
- **Proof:** type check clean, 103 tests pass (6 new for times in three timezones). Practice mode clicked through on a production build in a fresh browser with no wallet, at 1440 px and 390 px: land, start practice, bet $5, see it in My bets, cash out, about 20 seconds, no page errors. The same game showed the same kickoff on the board and the game page in Lagos, Nairobi and New York. Sign in still opens at once from the header and from the page (email field shown in about 0.5 s, sign-in scripts fetched only after the tap); with a saved session the header holds its placeholder until sign-in is ready. Not checked: a full sign-in with a real email, and the stream on a real phone.
- **Deployed (17 Dec) and checked on mysesame.app at 390 px:** unknown addresses return the 404 page; a practice bet of $5 on a game in play (Sharks v Golden Knights, 3 : 3 in the third period) showed beside the live score in My bets and cashed out, about 21 seconds from landing, no page errors; the sign-in sheet opened with its email field in 0.8 s; first-visit scripts on the board 0.96 MB.

## 2026-12-18 (Fri), after submissions closed

### Sesame on the Solana Breakpoint badge (deployed 18 Dec, not run on a badge yet)
- **What:** a Lua app for the badge (`badge/sesame/`): live games and the next to start, a game screen with each side's odds, back a side with practice money (stake on UP/DOWN), My bets with the live cash-out value, and Nearby, where two badges running Sesame challenge each other over the mesh (a call between friends, no stakes). "Demo mode, no real money" and the practice balance sit on every screen. Practice money lives on the badge. The LEDs flash when a bet is placed and when a game you hold changes score.
- **Why only practice money:** the badge holds no keys and its docs say never to put one on it. A real bet would need the phone wallet to sign through a Solana Pay QR code, which is a separate step and is not built.
- **Server:** two read-only routes sized for the badge (answers are cut at about 3.5 KB, numbers are 32-bit): `/api/badge/board` (live first, then the next 36 hours, prices in thousandths) and `/api/badge/bets?g=<game>:<market>,...` (sell price and result for held markets, up to 6 games). Code in `lib/badge.ts`.
- **Files:** `badge/sesame/main.lua`, `badge/sesame/app.json`, `lib/badge.ts`, `lib/badge.test.ts`, `app/api/badge/board/route.ts`, `app/api/badge/bets/route.ts`.
- **Proof (local):** 6 new tests pass; `tsc` and eslint clean. On today's real board the badge board came to 12 games in 2,865 bytes.
- **Not verified:** the Lua has not been run yet (the badge site's emulator needs the routes live and a signed-in account with X linked), the mesh challenge between two badges, and the routes on mysesame.app.

### Real bets from the badge through your agent and Sesame Limits (deployed 18 Dec, no real bet placed)
- **What:** the badge app gets an Agent tab. It shows a QR code; you scan it on your phone, sign in to Sesame, pick a 4-digit PIN, and the badge is paired with your agent for 24 hours. You can then switch the badge to real money: the banner changes to "Real money, your agent", stakes run from $5 up to your agent's per-bet cap and what is left today, and every bet asks for the PIN (kept in the badge's memory for 10 minutes after it works, never stored). The badge sends the side and the stake; Sesame's server places the bet with the agent's key, through the same path as every agent bet, so Sesame Limits on Solana caps the spend. The badge holds no key and signs nothing. The Agent tab shows today's spend, the cap, how long the pairing lasts, the last four bets, and Unpair.
- **Why:** the badge cannot sign, so the agent is the only way to bet real money from it, and it keeps the same limits as the web, X and the iPhone app.
- **Who is asking:** every badge request is signed by the badge server (Ed25519, `X-Badge-*` headers). `lib/badgeVerify.ts` checks the signature against the server's published key, the app id, a 60-second window, and (for anything that changes something) that the request id is new. A pairing code lasts 10 minutes and works once; a pairing is tied to that badge and that badge owner; five wrong PINs end it. The PIN is kept only as a salted scrypt hash (`lib/badgePair.ts`).
- **Country check:** betting from the badge, pairing a badge, and turning an agent on (`setup`) and asking it from the web (`ask`) now refuse blocked countries with "Betting is not available where you are." Before this, the agent routes had no country check. Requests that arrive through X and MCP come from those services' servers, so the person's country is not known there; that gap is not fixed.
- **Files:** `lib/badgeVerify.ts`, `lib/badgePair.ts`, `lib/badgePair.test.ts`, `lib/gd/askSide.test.ts`, `app/api/badge/{pair,me,bet,unpair}/route.ts`, `app/api/badge/_badge.ts`, `app/gameday/agent/badge/page.tsx`, `components/gd/BadgePair.tsx`, and changes to `app/api/gd/agent/[action]/route.ts`, `lib/gd/agent.ts` (`askSide`, `via: 'badge'`), `lib/agent/store.ts`, `lib/agent/view.ts`, `lib/gd/proof.ts`, `components/gd/Agent.tsx` (a paired badge shows on the agent page), `badge/sesame/main.lua`.
- **Proof (local):** 9 new tests pass (signature accepted once, refused when the body, app, time, key or a header is changed; codes work once and run out; pairing ends after 24 hours and only works on its badge; five wrong PINs end it; the agent's rules on a badge bet). Full suite 118 passed, `tsc` clean. The Lua parses (checked with luaparse) and uses no unknown names; this caught `until`, a reserved word in Lua, used as a field name. On a local server, unsigned and forged requests to `/api/badge/me` and `/api/badge/bet` get 401, and the pairing page renders.
- **Live check (18 Dec, after deploy):** on mysesame.app, `/api/badge/board` answers 200 with 2,811 bytes, `/api/badge/bets` 200, unsigned `/api/badge/me` and a forged `/api/badge/bet` 401, and `/gameday/agent/badge` 200.
- **Not verified:** a real badge request (needs the badge site's emulator), the pairing page with a signed-in wallet, and the bet itself: no agent has yet placed a real World bet through Sesame Limits, so the first one needs Afeez's approval and a tiny amount on mainnet.

### Feed back to Sesame's own design (deployed 18 Dec, deployment sesame-jg0ltvk3r, not committed)
- The 17 Dec commit (7fe1c93, "Feed redesign from earlier in the week") had replaced the feed with a news-list style meant for a separate Telegram feed concept: small game pictures on the right, a search box, the tabs in the header, and no Same bet or Bet against buttons. Afeez asked for the previous design back.
- `components/gd/Social.tsx`, `components/gd/People.tsx` and the feed rules in `components/gd/gd.css` are back to the version before that commit (9398770). Nothing else from that commit changed: practice first, the 404 page, the stream loading state and the one clock stay.
- Checked locally: typecheck and lint clean. On a 390 px phone the feed shows 12 posts with the game picture, the score, "Down 5%, now 1.81", Same bet, Bet against and share, and the page is 390 px wide. On a laptop the feed sits beside Who to follow, as before.
- Live check after the deploy: mysesame.app/gameday/people on a 390 px phone shows 12 posts in the restored design (game picture, Same bet, Bet against), page 390 px wide; /gameday and /api/badge/board answer 200.

### Badge app redesign (working tree, not committed)
- **What:** the Sesame badge app (`badge/sesame/main.lua`) has a new look and a clearer bet flow. One typeface (the badge's own sans at 14, 20 and 32), 16 px margins, black with one light blue accent for what you picked. Mono type only in the thin mode band at the top ("Demo mode, no real money" and the balance; orange "Real money, your agent" and what is left today when the agent is on).
- **Flow:** a game is now two screens. Pick a side: the game, a bar split by each side's chance, and the chances in large type (LEFT/RIGHT). Then the stake: what you back, the amount between up and down arrows (UP/DOWN), and what it returns. SELECT places a practice bet and shows a "Bet placed" screen with a tick; a real bet still asks to confirm and for the PIN, then shows "Sent to your agent".
- **Lists:** Games, My bets, Nearby and Agent are drawn as 44 px rows with a soft panel on the chosen row, the score or the value on the right, and a scroll marker when there are more rows than fit. My bets shows the live value with "Paid $10.00" under it. Full team names are used wherever they fit.
- **Rules kept:** the demo banner on every practice screen, practice money always labelled, real money only through the paired agent and its limits, no emoji, no dashes in copy. The arrows and tick are drawn on a canvas (Solana OS 0.5.9 or later) and simply don't show on older badges.
- **Checked:** the real `main.lua` run in the stand-in badge with live games from mysesame.app (18 screens: games, pick, stake, placed, my bets, cash out, nearby, agent, pairing, real money, confirm, PIN, sent), plus two three-way football games and a scrolled games list; the Lua parses with no stray globals. Not yet run on a physical badge.
- **Found on the real badge (Run on badge, 18 Dec):** the games list never loaded. Server logs show the badge asking for `/api/badge/board` every 6 seconds and getting 200, which is the app's retry after a failed load. The board was 3,167 bytes, under the documented 3.5 KB, but 3,869 bytes as the badge server passes it on (a quoted string), so the badge got it cut short. Fix in `lib/badge.ts`: the board is now capped by its quoted size (`wireBytes`), which keeps 9 of today's 12 games at 2,833 bytes quoted. Test updated; badge tests and typecheck pass. Not deployed yet.
- **Wi-Fi dropped when Sesame opened on the real badge (18 Dec):** an app with the mesh takes the radio from a Wi-Fi network on another channel. The app gave it back once at launch and then trusted its own flag. Now it checks `mesh.info()` every second off the Nearby tab and calls `mesh.pause()` again if the radio was taken, waits for `badge.online()` (showing "Connecting to Wi-Fi...") instead of counting a failure, and retries the games every 2 s until they load. Checked in the stand-in badge: radio taken back after launch, paused again within a second, games asked for within 2 s of Wi-Fi returning. `badge/sesame/main.lua` only, not committed.
- **Works on the real badge (18 Dec, about 20:44 WAT):** after Wi-Fi was rejoined, the new `main.lua` loaded live games over Run on badge and a practice bet was placed on the device (reported by Afeez). Server logs show the badge's calls to `/api/badge/board` and `/api/badge/bets` answered 200.

## 2026-12-19 (Sat)

### Sesame is live in the Solana badge App Store
- **What:** the Sesame badge app is published in the badge's App Store (reported by Afeez, 19 Dec). On the device it is listed under Apps as "Sesame v0.1.0".
- **Filmed on a real badge (18 Dec, two phone clips):** Sesame opened from Apps, live games loaded, a Valorant game (YFP Gaming 1-1 Leones, Map 3 of 5) at 72% and 29%, a practice stake raised from $5.00 to $10.00 (returns $13.88), "Bet placed" with the badge's LEDs flashing blue and the balance going from $100.00 to $90.00, then My bets showing $9.72 next to "Paid $10.00".
- **Film:** a 26.5 second film cut from that footage, every button press shown as it happens (`film/src/BadgeFilm.tsx`; `film/` is kept out of commits).
- **Listing link:** TODO Afeez.
- **Not verified on a badge:** Nearby between two badges, pairing a badge with an agent, and a real-money bet from the badge.

## 2026-12-22 (Tue)

### Google sign-in was failing; fixed in Privy and Google Cloud (no code change)
- **What broke:** pressing Google sent people to Google's error page: "The OAuth client was disabled" (`disabled_client`), seen in a fresh headless Chrome on mysesame.app. The client was in a Google Cloud project that was suspended. Apple sign-in is also off in Privy ("Login with Apple not allowed"), while the site copy still says "email, Google or Apple".
- **Fix (done by Afeez):** a new Google Cloud project used only for sign-in, a new Web OAuth client (redirect `https://auth.privy.io/api/v1/oauth/callback`), saved as Privy's custom Google credentials.
- **Checked:** the same fresh-browser test now reaches Google's own sign-in page with the new client and no error. A full sign-in with a real Google account is for Afeez to try.

### Sesame Limits closed on mainnet; new real-money agents off
- **Closed** program `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq` (run by Afeez with the deploy key): 1.22808492 SOL reclaimed to the deploy wallet. Close transaction `5hZkqsw2gwgQS5aMMQLAhiqeVuKzhgSESBwQmo4Cgi5VZKEzWuFxciwcCHWh7gCy9UP4zTFunK1UQykfZhUVsvU5`. Checked first: no user money sat under the program (one allowance, our own 8 Dec test, with an empty USDC pocket; about 0.003 SOL of rent stays there because the program had no close instruction).
- **Then sent** 1.228 SOL to `HcBkYtA1X5U4iPHrjo9GiXJXPrAem3LhHKBHR6sbNBYZ` (run by Afeez), transaction `54HwTLuqHQEdSRirwZrggLALz9fhJVmK2Qt2zjzP24a1HaJs8jk3SrCFJhCKmpC7thT7PpJAsMoWiCLfpCvJmGMQ`, finalized. The rest of the deploy wallet followed (run by Afeez), transaction `2MDwK4cUtrqPPnprSYALsNZXisqd8muVhGYHgS8BLbtW7qiRyArWTqG614PQsmmJnZmD3M3jXF1oXAmFHWhX7TQR`, finalized; the deploy wallet is now empty.
- **App (working tree, not committed):** one switch, `REAL_AGENTS = false` in `lib/gd/agent.ts`. The server refuses new agent setups and new badge pairings. The Agent page shows "Real-money agents are off for now." with the replay, and the badge pairing page says pairing is off. Agents already on (Swig wallets) keep working. The links to the closed program are gone, and the proof page, demo page, `llms.txt` and README say it was closed on 22 December.
- **Checked:** typecheck passes; lint on the changed files has the same 9 errors as before the change, none new; vitest 118 passed, 50 skipped; on a local dev server /gameday/agent, /gameday/agent/badge, /gameday/proof and /demo show the new copy.
