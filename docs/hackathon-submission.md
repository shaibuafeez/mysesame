# Submission text

Ready to paste into the submission form. Every statement is backed in [`implementation-status.md`](implementation-status.md). There are no usage numbers here, because Sesame has none it can prove.

## Project name

Sesame

## One line

Tell Sesame the bet you would make if you were watching the game. It watches for you, inside a budget held on Solana.

## Short description (under 300 characters)

Game-day prediction markets for football fans. Give Sesame a rule ("$5 on Arsenal if they go behind, at 2.0 or better") and a budget. It watches the score and odds, bets once, and explains every skip. The budget is an on-chain allowance, not a setting.

## Links

- Live app: https://mysesame.app
- Watch the agent work, no account: https://mysesame.app/gameday/agent#replay
- Practice money, no account: https://mysesame.app/gameday?demo=1
- Code: https://github.com/shaibuafeez/mysesame
- Limits program (devnet): https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq?cluster=devnet
- Video: (add when recorded)

## Full description

**The user and the problem**

A football fan with a game on and a phone in their hand. The bet they want is conditional: "if we go a goal down, I want us at better odds." They will not be at their phone when it happens. If they hand the job to software, they need to know it cannot spend more than they said.

**What Sesame does**

1. You give it a rule in plain words: "$5 on Arsenal if they go behind before the 70th minute, at odds of 2.0 or better."
2. You set a budget: so much a day, so much a bet.
3. It watches the score and the odds, bets once when the rule is met, and tells you why every time it does not: the odds were too low, the score was out of date, the budget was used.
4. The budget is an allowance on Solana. Our program, Sesame Limits, refuses a stake over the cap. The refusals are public transactions.

Around the agent is the game-day screen the Solana Foundation's Request for Startups describes: every open bet next to its live score. There is a feed of public bets with "Same bet" one tap from your own bet slip, live rooms, and practice money so anyone can try it with no account.

**Try it without an account**

Open https://mysesame.app/gameday/agent#replay and press Play. It is a replay: a made-up match, labelled as simulated, with no money. Each minute runs the same function the real agent runs, so you see it bet once, skip for low odds, and skip when the budget is used, each with its reason.

**Why Solana**

- A bet is one transaction signed by the fan's own wallet.
- The agent's budget is an on-chain allowance that software cannot argue with, not a row in our database.
- Bets are public, so copying one needs no sign-up from the person being copied.

**What we built during the hackathon**

Sesame existed before 1 December; commit ed8f726 is the baseline. Built since, each with its commit in HACKATHON.md:

- The agent's score rule and the public replay, with one decision function shared by the real agent, the replay and AI apps.
- Agent wallets with a daily budget and a per-bet cap, and proof that World refuses any limits program inside its own bets.
- World as the venue, with esports from Jupiter in the same bet slip.
- Practice money with no sign-in.
- The feed of public bets, with "Same bet" and "Bet against".
- Live rooms rebuilt camera first, pick your teams, real club badges, the Live page, topic pages.
- Phoenix perps and Solflare sign-in.

**What is ours, and what is not**

Ours: the game-day screens, the rule engine and agent, the Sesame Limits program, the feed, live rooms and practice mode. Not ours: markets, prices, scores and settlement are World's and Jupiter's; the perps order book is Phoenix's.

**What is not finished, said plainly**

- Sesame Limits runs on devnet. On mainnet the agent's daily allowance is held by a Swig wallet.
- The score rule is new this week. It is tested and shown in a labelled replay. It has not yet placed a real bet.
- The feed shows public bets on World's markets from any app, not Sesame's own users. We report no usage numbers.
- The iPhone app runs in the simulator and is not on TestFlight.

**Checks**

72 app tests and 25 program tests pass. The commands and results are in docs/verification.md.

18+ only. Not available in the US, South Korea and other restricted places.
