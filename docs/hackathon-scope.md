# Hackathon scope

Sesame existed before the hackathon. This page separates the two.

## Before 1 December 2026

Commit `ed8f726` ("pre-hackathon baseline", dated 30 November 2026) holds everything that existed before. In it, already:

- the board, game pages, the bet slip and the book (on Jupiter Predict at the time);
- the For you ranking;
- the agent with price rules ("bet when the odds reach X"), its Swig wallet and the first Sesame Limits program with its devnet transactions;
- perps on Jupiter;
- People and the leaderboard;
- the first iPhone app.

**Needs the owner's confirmation:** the baseline is one commit, so the dates of work inside it cannot be read from history.

## During the hackathon (1 to 8 December 2026)

The list, with a commit for each item, is in [`../HACKATHON.md`](../HACKATHON.md). The day-by-day log with reasons and proof is [`../CHANGELOG-HACKATHON.md`](../CHANGELOG-HACKATHON.md).

Added on 7 December and **not committed or deployed yet**:

- the score rule ("if they go behind") and the shared rule evaluator, `lib/gd/rule.ts`;
- the public agent replay, `components/gd/AgentReplay.tsx`;
- these `docs/` pages.

## Other people's work we build on

| What | Used for |
|---|---|
| World (world.xyz) | Markets, prices, scores, orders and settlement. |
| Jupiter | Esports markets, perps, token swaps for fees. |
| Phoenix | Perps order book. |
| Polymarket's public API | Team badges and question pictures only. |
| ESPN's logo server | NBA, NFL and NHL badges. |
| Privy | Sign-in and embedded wallets. |
| Swig | The agent's allowance wallet on mainnet. |
| Cloudflare Workers and Realtime | Live rooms and camera relay. |
| DiceBear "Adventurer" by Lisa Wischofsky, CC BY 4.0 | The drawn faces. |
| Next.js, React, Anchor, Expo | Frameworks. |
