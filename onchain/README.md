# Sesame Limits

Sesame's betting agent places bets for you while you watch, work or sleep. Its spending limits are not a promise in our server: they are enforced by this Solana program.

- **The money sits in a vault the program owns.** The agent never holds your budget.
- **The agent can only ask for one stake at a time** (`spend`). The program refuses it if:
  - it is over the **per-bet cap**;
  - it would pass the **daily budget** in the current 24-hour window;
  - you have **revoked** the agent;
  - it is going anywhere but **the agent's own betting pocket**.
- **Only you can change the caps, take money back or revoke.** Revoking returns everything in the vault to you in the same instruction.

Program id: `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq` (Anchor 0.31.1). **[Live on devnet](https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq?cluster=devnet)**, with its interface (IDL) published, so Explorer decodes every instruction.

## See it refuse, on chain

A public run on devnet, using a test token in place of USDC, with a $20 daily budget and a $5 per-bet cap (`onchain/tests/devnet-demo.test.ts`). The refused stakes were sent without preflight, so they sit on chain as failed transactions carrying the program's own error.

| Step | Result | Transaction |
|---|---|---|
| Open the allowance | accepted | [view](https://explorer.solana.com/tx/27r8e4vjNHRBJTk1gpXe864cX1uy2VAAhfkRtsHTKKn9ASfsfLpz9YR5StHp4VkqtN9i2D55CyN6NXHZbuu3cRt3?cluster=devnet) |
| Fund the vault | accepted | [view](https://explorer.solana.com/tx/4kFabJtZVSmjvfSD9K74hrquckPQLbQ1vVASEBLvMk14a91nrmDnhe3ruhuJdUvxizyJKjombZVM9p9PAZEffjAn?cluster=devnet) |
| $5 stake | accepted, paid to the pocket | [view](https://explorer.solana.com/tx/5VGJdQ9PVBfpzt9MBvFN957RrwqTAMBjHThCAGTt7GfyVWSo9QdFKJx5egvE9JqjvaCHnZpK7i69SxX8PddPUt8s?cluster=devnet) |
| $6 stake | **refused**: `OverPerBetCap` (6003) | [view](https://explorer.solana.com/tx/4CfCLfxCWpyQ1UzVkhikPYNMiU4TbSazrDqcuGoxxHYPiLgVCHLDHVHfNcZgyD6L4v6yLbU9TapoCQxX8tzNvBmi?cluster=devnet) |
| Revoke | accepted, vault returned to the owner | [view](https://explorer.solana.com/tx/HJBdJVCNkREnkoc5z3ftreTXBNWq6NfgLTtykJTrw1cemMNNQSa2bajuCGAiNqSYm6qxJwje4VVtBjbi5FmgUhH?cluster=devnet) |
| $1 stake after revoke | **refused**: `Revoked` (6001) | [view](https://explorer.solana.com/tx/5dffBzSa4zYQhvCpYKBvNrcM91LdiT2kvCrnD6Ax35kWexwUzXF4N8mUWq1vXug9Ba9MjdAfoyvWbCn3YPWWBn1x?cluster=devnet) |

## Accounts

| Account | Seeds | Holds |
|---|---|---|
| `Allowance` | `["allowance", owner]` | owner, agent, pocket, mint, `daily_cap`, `per_bet_cap`, `spent_in_window`, `window_start`, `revoked` |
| vault (SPL token account) | `["vault", allowance]` | the agent's budget, in USDC; its authority is the `Allowance` PDA |

## Instructions

| Instruction | Signer | What it does |
|---|---|---|
| `open(daily_cap, per_bet_cap)` | owner | creates the allowance and the vault, and names the agent and its pocket |
| `reset(daily_cap, per_bet_cap)` | owner | points the allowance at a new agent and pocket, and clears a revoke |
| `set_limits(daily_cap, per_bet_cap)` | owner | changes the caps |
| `spend(amount)` | agent | pays one stake from the vault to the pocket, if every limit holds |
| `withdraw(amount)` | owner | moves money from the vault back to the owner's own token account |
| `revoke()` | owner | stops all stakes and returns the whole vault to the owner |

Refusals are program errors:

| Code | Error |
|---|---|
| 6001 | `Revoked` |
| 6003 | `OverPerBetCap` |
| 6004 | `OverDailyBudget` |
| 6007 | `NotTheAgent` |
| 6008 | `NotThePocket` |
| 6009 | `NotTheOwner` |

## How Sesame uses it

1. **Setup:** you approve one transaction. It creates the agent's pocket, opens your allowance and moves the first day's budget into the vault (`lib/agent/limitsWallet.ts`).
2. **Each bet:** when a waiting bet's price arrives, the agent first calls `spend(stake)`. Only if Solana accepts does the pocket place the Jupiter Predict order (`lib/agent/engine.ts`).
3. **The Agent page:** it links your allowance account on Solana Explorer.

## Verify it yourself

Run every rule against a local validator. Each test passes only if the program itself refuses.

```sh
cd onchain && anchor build
cd .. && LIMITS_IT=1 npx vitest run onchain
```

What the suite covers:

- **Accepted:** a stake within the limits lands in the pocket.
- **Refused:**
  - $6 against a $5 per-bet cap (`OverPerBetCap`);
  - a fifth $5 stake against a $20 daily budget (`OverDailyBudget`);
  - a stranger asking for a stake (`NotTheAgent`);
  - a stake sent to another account (`NotThePocket`);
  - a withdrawal to someone else (`NotTheOwner`);
  - any stake after revoke (`Revoked`).
- **Revoke and reset:** revoke empties the vault back to the owner, and reset hands the allowance to a new agent.

## Deploy

```sh
# devnet
solana program deploy target/deploy/sesame_limits.so --program-id target/deploy/sesame_limits-keypair.json --url devnet

# mainnet (from a funded keypair; the ~1.4 SOL is rent, returned if the program is ever closed)
solana program deploy target/deploy/sesame_limits.so --program-id target/deploy/sesame_limits-keypair.json --url mainnet-beta --keypair <your keypair>
anchor idl init 9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq --filepath target/idl/sesame_limits.json --provider.cluster mainnet --provider.wallet <your keypair>
```

After the mainnet deploy, set these environment variables in Vercel:

| Variable | Value | Effect |
|---|---|---|
| `AGENT_LIMITS` | `1` | new agents run on this program instead of Swig |
| `NEXT_PUBLIC_LIMITS_CLUSTER` | `mainnet-beta` | the Agent page links mainnet |
