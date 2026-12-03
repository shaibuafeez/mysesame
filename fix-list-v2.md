# Sesame fixes, round 2 (sesame-ecru.vercel.app)

These come from a re-review on 30 Nov 2026. Most round 1 items are fixed. Work top to bottom. Don't commit, push or deploy until I say so, and no Co-Authored-By lines.

## P0: correctness judges will notice
1. **Finished games still look bettable.** On a game marked "Final" (e.g. CF Cruz Azul 2-2 Club León), the Draw row still shows "Few offers right now / Yes 99¢+ / No <1¢". Once a game ends, hide or disable the buy buttons, show the winning outcome as "Settled", and block the order ticket.
2. **The public bets view uses "you" wording.** On `/gameday?watch=<wallet>` and in "On your games", someone else's book says "You have a bet here", "YOU PUT IN" and "On your games". When you're viewing another wallet, switch to "They have a bet here", "Put in" and "On their games".
3. **Numbers don't match.**
   - The public bet shows "Bought at 89¢", while the live feed shows "$976.08 on No draw at 91¢". Use one source, either the average fill price or each individual fill.
   - "YOU PUT IN $1,072.82" doesn't match the $976 bet. Check whether the total includes other bets, and if so label it "Total in play".
   - A game row shows "70% chance", but the ticket says "71% chance". Use the same number in both places: the mid price, or the buy price labelled as such.
4. **Stale prices on live games.** "Over 4.5 30¢" at 2-2 in the 90th minute and "Exact score Yes 77¢" look wrong. Check for stale order books or mismatched market ids. If the liquidity is thin or the price is stale, show "Few offers right now" instead of a misleading price.
5. **Worth-now changes between loads** ($313.34 vs $277.18) with no explanation. Add "Live value, updates with prices" and a timestamp.

## P1: the game-day core (Kyle Samani RFS)
6. **My own live book.** After sign-in, `/gameday/book` should show every open position next to its live score, plus totals: in play, worth now, if every bet wins, and the biggest swing game right now. The public view already does this for other people, so reuse it for the user's own bets.
7. **Real on-chain limits for the hackathon.** The Agent page says "Solana enforces that limit". Back that up with a small Solana program, deployed and linked, that holds a daily budget and a per-bet cap the user can revoke, and make the agent's bets go through it. Show the program id and an explorer link on the Agent page and in the demo.
8. **Cash-out on the ticket.** Add one line about cash-out to the order ticket, for example "Cash out any time at the live price".

## P2: UI and mobile
9. **Mobile bottom bar overlaps content.** Add bottom padding equal to the bar height plus `env(safe-area-inset-bottom)`, and make the bar solid instead of translucent.
10. **Footer is half width,** and its divider stops at the midpoint. Make the footer full width.
11. **Search labels.** The heading says "8 GAMES" for markets. Use "Markets", or split the results into Games and Markets. Fix the garbled result title "45PM-12:00AM ET", which probably comes from bad title parsing.
12. **Sort multi-date markets by date,** e.g. the Netanyahu rows: December 31, then March 31 2027, then June 30 2027.
13. **`#alerts`** still loads the board. Remove the hash route or build the view.
14. **ITF tennis players show a generic UN-flag icon.** Use the player's country flag, or no icon.
15. **The People API returns 429** on `/api/gd/leaders`. Add a server-side cache, since it's silent now but wasteful.

## P3: check
16. Rename the `yosuku_theme` localStorage key to `sesame_theme` and migrate the old value.
17. Recheck the esports watch stream (Valorant was black last time) while a match is live, and add a poster image with "Stream unavailable" text as a fallback.

## Done when
- No finished game shows buy buttons.
- Every price, chance and amount shown in two places matches.
- A signed-in user sees their own live book with totals.
- The on-chain limit program is deployed and visible on the Agent page.
- On mobile, the bottom bar covers nothing.
