# Sesame Limits

Sesame's betting agent places bets for you while you watch, work or sleep. Its spending limits are not a promise in our server: they are enforced by this Solana program.

- **The money sits in a vault the program owns.** The agent never holds your budget.
- **The agent can only ask for one stake at a time** (`spend`). The program refuses it if:
  - it is over the **per-bet cap**;
  - it would pass the **daily budget** in the current 24-hour window;
  - you have **revoked** the agent;
  - it is going anywhere but **the agent's own betting pocket**.
- **Only you can change the caps, take money back or revoke.** Revoking returns everything in the vault to you in the same instruction.

Program id: `9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq` (Anchor 0.31.1). **[Live on mainnet](https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq)** since 8 December 2026 and **[on devnet](https://explorer.solana.com/address/9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq?cluster=devnet)**, the same bytes on both: 241,576 bytes, sha256 `4093eb173a656ff3935883e68f7a59c2a5c64202352f18de870e17f69396c042`. Its interface (IDL) is published on devnet, so Explorer decodes every instruction there; it is not published on mainnet yet. Its first mainnet transactions are below. Nobody outside the team has reviewed it.

## See it refuse, on chain

On mainnet, 8 December, with real USDC, a $20 daily budget and a $5 per-bet cap (`onchain/tests/mainnet-proof.test.ts`, results in `onchain/mainnet-proof.json`). A scripted run from the deploy wallet. The $5 went from the vault to the pocket and was then returned to the owner.

| Step | Result | Transaction |
|---|---|---|
| Open the allowance | accepted | [view](https://explorer.solana.com/tx/mXeSFx7K1JXe5RLh3aZAgJR6BeZwEDVoHT7NKPN1jDQ1RDkBeNAMkX9HHdoZtjU79Tpe5cUds97BhjmEabAvkvg) |
| $6 stake | **refused**: `OverPerBetCap` (6003) | [view](https://explorer.solana.com/tx/42sduM8PYG8wRXbihbzB24NhGfUcCz3TvSkKRQFBgtxNbi39FHQMP3BMPbg8bTR43Gm7hdUhRqr7DJVFmKX2AE7c) |
| Put $5 in the vault | accepted | [view](https://explorer.solana.com/tx/2kTpMg5TWG4SFL4w4Ti2ShrudHfMUwdARrs7sBA6t5vKWAJMpg7w4Nn5rtwN6MWZqPFzpqkjMUhtr6fbwyQhMYHJ) |
| $5 stake | accepted, paid to the pocket | [view](https://explorer.solana.com/tx/2LifRyQfS62uWmuw9LVp64GpoEqkv563oxpAMyN3G47uuUhoWX4oqBWt2gLoDk5Gg1uXL1eXQuGGDtrJcgBFCQWh) |
| Revoke | accepted | [view](https://explorer.solana.com/tx/4up9bPqBpttLmuSmwwAcoTQqurToLJYrVfV8bc9t9WrC15aRibnurLHspd8aufb1ZEK1WKVyFPN9vJrCSGX2W4Z) |
| $1 stake after revoke | **refused**: `Revoked` (6001) | [view](https://explorer.solana.com/tx/4Ter3RaG8CXsHfme4E2gLMdtcXMv9ZY4Hqqvht5tXYWH7iZuQ9sBFyPNmuTUvMZsqWJNzwXWGecc1FVhG1UXHmYJ) |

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
2. **Each bet:** when a waiting bet's price arrives, the agent first calls `spend(stake)`. Only if Solana accepts does the pocket place the World bet, which World's Lander co-signs (`lib/agent/engine.ts`).
3. **The Agent page:** it links your allowance account on Solana Explorer.

## Where the limit sits, and why

The program decides how much money can ever reach the agent's pocket: one stake at a time, each under the per-bet cap, all of them under the daily budget. So the most the agent can lose for you is the daily budget, even if Sesame's server were taken over. What the pocket does with a stake once it holds it is Sesame's code, not this program.

We tried to go further and put the program around the bet itself. That version is built and tested (agent wallets, below). It cannot be used with World, the venue the agent bets on: World's swap program (`DF1ow4…`) checks every other program in the transaction and refuses unless each one is on its own list. Run against copies of the mainnet accounts of a real World bet (`node onchain/scripts/world-shield.mjs <event ticker>`, nothing is sent):

| The same World bet | Result |
|---|---|
| alone, or exactly as World built it | passes |
| with System Program or Token-2022 instructions before and after | passes |
| with a Memo after | passes |
| with an Address Lookup Table instruction after | **refused** |
| with a Sesame Limits instruction before, or after | **refused** |
| called from inside Sesame Limits | **refused** |

So no limits program (ours, Swig or any other) can sit inside a World bet today. The cap has to sit where the money enters the pocket, and that is what is deployed.

## Agent wallets (built and tested, not deployed)

`src/agent.rs`, behind the `agent-wallet` feature, which the deployed program leaves out. The agent bets from a wallet that belongs to the program (no private key exists for it). The agent key can only call `bet`: the program calls an allowed venue, signing for the wallet, then measures the wallet before and after. It refuses if stablecoins left over the per-bet cap or the daily budget, if money left and nothing came back, if a token account left the wallet or got a delegate or close authority, if the wallet itself changed, or if more than 0.01 SOL left. Only the owner can withdraw. It is ready for a venue that allows being called from another program.

```sh
cd onchain/programs/sesame-limits && cargo build-sbf --features test-venue \
  && cp ../../target/deploy/sesame_limits.so ../../target/deploy/sesame_limits_test.so && cargo build-sbf
cd ../mock-venue && cargo build-sbf
cd ../../.. && LIMITS_IT=1 npx vitest run onchain/tests/agent.test.ts
```

16 tests against a stand-in venue with attack modes (`programs/mock-venue`): a bet exactly at the cap passes, one millionth of a dollar more is refused; the daily budget to the cent; sales are never capped; taking the stake with nothing back, burning a position, approving a delegate, handing over or adding a close authority to the money account, draining SOL and taking over the wallet are each refused with this program's own error; a stranger cannot bet; a plain token transfer is not a venue; the venue's co-signer is still required; revoke, owner-only withdraw, and handing the wallet to a new agent key.

## Verify it yourself

Run every rule against a local validator. Each test passes only if the program itself refuses.

```sh
# Build in program format v3. Devnet no longer takes new programs in v0, v1 or v2 (SIMD-0500),
# and `anchor build` with older tools still makes v0.
cd onchain/programs/sesame-limits && cargo build-sbf --arch v3 --tools-version v1.58
cd ../../.. && LIMITS_IT=1 npx vitest run onchain/tests/limits.test.ts onchain/tests/agent.test.ts --no-file-parallelism

# A whole agent's life with the real USDC mint copied from mainnet, then the same through the app's own code
MAINNET_COPY=1 npx vitest run onchain/tests/mainnet-copy.test.ts
MAINNET_COPY=1 npx vitest run onchain/tests/app-path.test.ts
```

A v3 program needs a 4.x `solana-test-validator` to load and a 4.x `solana` CLI to deploy; 3.x refuses the file. The agent-wallet test builds below need the same `--arch v3 --tools-version v1.58` flags.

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

# mainnet (target/deploy/sesame_limits.so is the deploy build, without agent wallets). Done on
# 8 December 2026: transaction 5dw7bTrQZwTxAkPmVNuNx86qcZDnTJhnfkf31XadDU2UDiH4qxSRGRKq43Y17tV38KTo2cJBPDPu5tGxR5oYtQEo.
# 1.228 SOL stays as rent (returned if the program is ever closed). The wallet should hold about twice
# that during a first deploy. The command below is now how an upgrade is sent, by the upgrade key.
solana program deploy target/deploy/sesame_limits.so --program-id target/deploy/sesame_limits-keypair.json --url mainnet-beta --keypair <your keypair>
anchor idl init 9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq --filepath target/idl/sesame_limits.json --provider.cluster mainnet --provider.wallet <your keypair>
```

After the mainnet deploy, set these environment variables in Vercel:

| Variable | Value | Effect |
|---|---|---|
| `AGENT_LIMITS` | `1` | new agents run on this program instead of Swig |
| `NEXT_PUBLIC_LIMITS_CLUSTER` | `mainnet-beta` (the default when unset) | the Agent page links mainnet |
