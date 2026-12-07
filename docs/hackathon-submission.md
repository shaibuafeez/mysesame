# Submission text

Draft for the submission form. Every statement here is backed in `implementation-status.md`. Nothing here is a usage number, because Sesame has none it can prove.

## The request we answer

> "a single live screen showing a football fan's open prediction-market positions across several games, built on top of existing trading and settlement layers."
>
> Kyle Samani, "Game-day mode for prediction markets", Solana Foundation Request for Startups

## Who it is for, and the problem

A football fan with a game on and a phone in their hand, who is not a trader. Two problems:

1. Their bets and the scores that decide them are in different apps.
2. The bet they want is conditional ("if we go a goal down, I want us at better odds"), and they will not be at their phone when it happens.

## What Sesame does

- **One screen for game day.** Every open bet next to its live score, on World's markets on Solana.
- **A rule, with a budget.** "Five dollars on Arsenal if they go behind before minute 70, at odds of two or better." Sesame watches the score and the odds, bets once, and says why whenever it does not. Anyone can watch this work in a replay on the Agent page, with no account.
- **Limits the agent cannot argue with.** The agent's money sits in an allowance on Solana. It can move at most the daily budget, and only into its own pocket.
- **Other people.** Public bets as posts, with "Same bet" one tap from your own slip, and live rooms.
- **Practice money.** Everything with pretend money and no sign-in.

## Why Solana

- A bet is one transaction signed by the fan's own wallet, and it settles in about a second.
- The agent's budget is an on-chain allowance, not a setting in our database. Our program, Sesame Limits, refuses a stake over the cap; the refusals are public transactions.
- Books are public, so following and copying needs no sign-up from the person being followed.

## What is ours

The game-day screens, the rule evaluator and agent, the Sesame Limits program, the feed and live rooms, practice mode, and the work to put two venues behind one bet slip. Markets, prices and settlement are World's and Jupiter's.

## Honest limits

- Sesame Limits runs on **devnet**. On mainnet the agent uses a Swig wallet for its daily allowance.
- The score rule is new this week. It is unit tested and shown in a labelled replay. It has **not** placed a real bet.
- The feed and leaderboard show **World's public activity**, not Sesame's own users. Sesame reports no usage numbers.
- The iPhone app runs in the simulator with practice bets. It is not on TestFlight.
- 18+ only. Not available in the US, South Korea and other restricted places.

## Business idea (a hypothesis, not measured)

A small fee on bets the agent places, or a monthly price for the agent. Neither is built or tested.

## Links

- Live: https://mysesame.app
- Practice money: https://mysesame.app/gameday?demo=1
- Agent and replay: https://mysesame.app/gameday/agent
- Limits program (devnet): https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq?cluster=devnet
- What we built this week: `HACKATHON.md`
