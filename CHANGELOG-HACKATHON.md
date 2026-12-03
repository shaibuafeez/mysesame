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

### Phoenix perps on Trade (local, not deployed)
- **What:** venue switch Jupiter | Phoenix (`/gameday/trade?venue=phoenix`). Phoenix shows its live order book (14 levels, every second), mark price, funding (a year), open interest, max leverage and its own candles. Trading: one-time activation (Phoenix co-signs), deposit from the wallet's USDC (Rise SDK), isolated market orders (Phoenix's transaction builder), cash out (reduce-only), move the Phoenix balance back. Every transaction is simulated on the server before the wallet sees it. Blocked for the US, Canada, the UK and the other blocked countries.
- **Files:** `lib/perps/phoenix.ts`, `app/api/phoenix/[action]/route.ts`, `components/gd/Trade.tsx`, `components/gd/gd.css`. SDK `@ellipsis-labs/rise` 0.11.1 (pinned).
- **Proof:** all read endpoints answered with live data (SOL, BTC, ETH); an order ($6 BTC long, 3×) and a withdrawal simulated OK as a real Phoenix trader; activation and deposit transactions build (the deposit's simulation fails only for lack of USDC in that test wallet, which shows the instruction is right); screenshots of the venue on desktop and phone and the ticket.
- **Not verified:** a real signed Phoenix trade (needs Afeez's approval and a small amount).

### Continue with Solflare (local, not deployed)
- **What:** a first-class Solflare button in sign-in: Solflare's own icon when installed; on a phone without it, opens Sesame in Solflare's in-app browser; on a computer, links to get it.
- **Files:** `components/gd/Account.tsx`.
- **Proof:** screenshot of the sign-in sheet. **Not verified:** connecting a real Solflare wallet.

### World ID, only real people go live (local, not deployed, switched off)
- **What:** "Verify with World ID" (IDKit 4.6.0, World ID 4.0); the proof is bound to the wallet and checked by World's verifier; one person per account; going live needs it (screen and live-token route); a "human" badge beside verified people.
- **Note:** built for World ID, not for the judge "World", which is world.xyz (a Solana prediction market). Off until a World ID app is configured. Not verified end to end.

### GitHub About
- Repo description and website updated (not a product feature).
