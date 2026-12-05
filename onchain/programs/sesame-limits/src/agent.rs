//! Agent wallets: the agent bets from a wallet that belongs to this program.
//!
//! The wallet is a program address with no private key, so nothing but this program can ever sign
//! for it. The agent's key can do exactly one thing with it: `bet`, which hands one instruction to
//! an allowed betting program (World's, in the mainnet build) with the wallet signing, and then
//! checks what actually happened:
//!
//!   - the stablecoins that left the wallet fit the per-bet cap and the day's budget;
//!   - if anything left, something came back into the wallet (a position for a stake, money for a
//!     position), so a stake cannot be routed to somebody else;
//!   - the wallet and its token accounts still belong to the wallet, with no delegate and no close
//!     authority, so nothing can be set up to be taken later;
//!   - at most 0.01 SOL left the wallet (rent for a new position account).
//!
//! If any check fails the whole transaction is undone, bet included. Only the owner can withdraw,
//! change the caps, name a new agent key or revoke.
//!
//! The caps are measured, not declared: the program reads the balances before and after the venue
//! runs, so they hold however the venue's instruction was built.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
    system_instruction, system_program,
};

use crate::{check_caps, LimitsError, WINDOW_SECS};

/// World's betting program (its bets run through it, with World's Lander co-signing).
pub const WORLD: Pubkey = anchor_lang::pubkey!("DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH");
/// A stand-in venue for the test suite only; never part of the mainnet build.
#[cfg(feature = "test-venue")]
pub const TEST_VENUE: Pubkey = anchor_lang::pubkey!("3a8KqKBfkpEwtXftKB7VorTfAjvQJvVVyp5KxVAYPQj6");

pub const TOKEN: Pubkey = anchor_lang::pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const TOKEN_2022: Pubkey = anchor_lang::pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");

/// Most SOL the wallet may lose in one bet: rent for a new token account or two.
pub const SOL_PER_BET: u64 = 10_000_000;
/// How many stablecoins count as money (World's CASH, and USDC).
pub const MAX_MINTS: usize = 2;

#[cfg(feature = "test-venue")]
pub fn is_venue(k: &Pubkey) -> bool {
    *k == WORLD || *k == TEST_VENUE
}
#[cfg(not(feature = "test-venue"))]
pub fn is_venue(k: &Pubkey) -> bool {
    *k == WORLD
}

#[account]
#[derive(InitSpace)]
pub struct AgentState {
    pub owner: Pubkey,
    /// The only key that may call `bet`.
    pub agent: Pubkey,
    /// The stablecoins whose outflow counts against the caps.
    pub mints: [Pubkey; MAX_MINTS],
    pub n_mints: u8,
    pub daily_cap: u64,
    pub per_bet_cap: u64,
    pub spent_in_window: u64,
    pub window_start: i64,
    pub revoked: bool,
    pub bump: u8,
    pub wallet_bump: u8,
    /// Bets that went through, and everything they staked, for anyone to check.
    pub bets: u64,
    pub staked: u64,
}

impl AgentState {
    fn counts(&self, mint: &Pubkey) -> bool {
        self.mints[..self.n_mints as usize].contains(mint)
    }
}

// ── reading token accounts (the classic program and Token-2022 share the first 165 bytes) ──────

#[derive(Clone, Copy)]
struct Tok {
    mint: Pubkey,
    owner: Pubkey,
    amount: u64,
    delegate: bool,
    close_authority: bool,
}

fn read_tok(a: &AccountInfo) -> Option<Tok> {
    if a.owner != &TOKEN && a.owner != &TOKEN_2022 {
        return None;
    }
    let d = a.try_borrow_data().ok()?;
    // Token-2022 marks accounts (type 2) past byte 165; a mint is never read as an account.
    if d.len() < 165 || (d.len() > 165 && d[165] != 2) {
        return None;
    }
    Some(Tok {
        mint: Pubkey::try_from(&d[0..32]).ok()?,
        owner: Pubkey::try_from(&d[32..64]).ok()?,
        amount: u64::from_le_bytes(d[64..72].try_into().ok()?),
        delegate: d[72..76] != [0, 0, 0, 0],
        close_authority: d[129..133] != [0, 0, 0, 0],
    })
}

/// A key not yet holding anything: it may become one of the wallet's token accounts during the bet.
fn is_empty(a: &AccountInfo) -> bool {
    a.lamports() == 0 && a.data_is_empty()
}

struct Before {
    key: Pubkey,
    tok: Option<Tok>, // Some: one of the wallet's token accounts. None: empty, may be created.
}

// ── instructions ────────────────────────────────────────────────────────────────────────────────

pub fn open_agent(ctx: Context<OpenAgent>, daily_cap: u64, per_bet_cap: u64, mints: Vec<Pubkey>) -> Result<()> {
    check_caps(daily_cap, per_bet_cap)?;
    require!(!mints.is_empty() && mints.len() <= MAX_MINTS, LimitsError::BadMints);
    let g = &mut ctx.accounts.agent_state;
    g.owner = ctx.accounts.owner.key();
    g.agent = ctx.accounts.agent.key();
    g.mints = [Pubkey::default(); MAX_MINTS];
    g.mints[..mints.len()].copy_from_slice(&mints);
    g.n_mints = mints.len() as u8;
    g.daily_cap = daily_cap;
    g.per_bet_cap = per_bet_cap;
    g.spent_in_window = 0;
    g.window_start = Clock::get()?.unix_timestamp;
    g.revoked = false;
    g.bump = ctx.bumps.agent_state;
    g.wallet_bump = ctx.bumps.wallet;
    g.bets = 0;
    g.staked = 0;
    emit!(AgentSet { owner: g.owner, agent: g.agent, wallet: ctx.accounts.wallet.key(), daily_cap, per_bet_cap });
    Ok(())
}

/// The owner names the agent key and the caps. Clears a revoke; the day's spending so far stands.
pub fn set_agent(ctx: Context<AgentOwner>, agent: Pubkey, daily_cap: u64, per_bet_cap: u64) -> Result<()> {
    check_caps(daily_cap, per_bet_cap)?;
    let wallet = Pubkey::create_program_address(&[b"wallet", ctx.accounts.agent_state.key().as_ref(), &[ctx.accounts.agent_state.wallet_bump]], &crate::ID)
        .map_err(|_| error!(LimitsError::WalletChanged))?;
    let g = &mut ctx.accounts.agent_state;
    g.agent = agent;
    g.daily_cap = daily_cap;
    g.per_bet_cap = per_bet_cap;
    g.revoked = false;
    emit!(AgentSet { owner: g.owner, agent, wallet, daily_cap, per_bet_cap });
    Ok(())
}

pub fn revoke_agent(ctx: Context<AgentOwner>) -> Result<()> {
    ctx.accounts.agent_state.revoked = true;
    emit!(AgentRevoked { owner: ctx.accounts.agent_state.owner });
    Ok(())
}

/// One bet: `data` is the venue instruction's data, and the remaining accounts are its accounts in
/// order, exactly as the venue built them (the wallet in the bettor's place).
pub fn bet<'info>(ctx: Context<'_, '_, 'info, 'info, AgentBet<'info>>, data: Vec<u8>) -> Result<()> {
    let g = &ctx.accounts.agent_state;
    require!(!g.revoked, LimitsError::Revoked);
    let venue = ctx.accounts.venue.key();
    require!(is_venue(&venue) && ctx.accounts.venue.executable, LimitsError::NotAVenue);
    let wallet_info = ctx.accounts.wallet.to_account_info();
    let wallet = wallet_info.key();
    let state_key = g.key();
    let accounts = ctx.remaining_accounts;
    require!(accounts.iter().all(|a| a.key() != state_key), LimitsError::BadAccounts);

    // Before: the wallet's token accounts in this instruction, and empty keys that may become ones.
    let mut before: Vec<Before> = Vec::new();
    for a in accounts.iter() {
        if before.iter().any(|b| b.key == a.key()) {
            continue;
        }
        match read_tok(a) {
            Some(t) if t.owner == wallet => before.push(Before { key: a.key(), tok: Some(t) }),
            None if is_empty(a) => before.push(Before { key: a.key(), tok: None }),
            _ => {}
        }
    }
    let lamports_before = wallet_info.lamports();

    // The venue runs with the wallet signing. Every other signer is one the transaction already has
    // (World's Lander, for a World bet).
    let metas = accounts
        .iter()
        .map(|a| AccountMeta { pubkey: a.key(), is_signer: a.is_signer || a.key() == wallet, is_writable: a.is_writable })
        .collect();
    let ix = Instruction { program_id: venue, accounts: metas, data };
    let mut infos = accounts.to_vec();
    infos.push(ctx.accounts.venue.to_account_info());
    let seeds: &[&[u8]] = &[b"wallet", state_key.as_ref(), &[g.wallet_bump]];
    invoke_signed(&ix, &infos, &[seeds])?;

    // After: the wallet is still a plain wallet, and lost little SOL.
    require!(wallet_info.owner == &system_program::ID && wallet_info.data_is_empty(), LimitsError::WalletChanged);
    let sol_lost = lamports_before.saturating_sub(wallet_info.lamports());
    require!(sol_lost <= SOL_PER_BET, LimitsError::TooMuchSol);

    // After: every token account is still the wallet's, clean, and what moved is measured.
    let g = &ctx.accounts.agent_state;
    let (mut out, mut back): (i128, i128) = (0, 0);
    let mut fell: Vec<Pubkey> = Vec::new(); // mints that left the wallet
    let mut rose: Vec<Pubkey> = Vec::new(); // mints that came in
    for b in before.iter() {
        let a = accounts.iter().find(|a| a.key() == b.key).ok_or(error!(LimitsError::BadAccounts))?;
        let now = read_tok(a);
        let (was, is) = match (b.tok, now) {
            (Some(t), Some(n)) => {
                require_keys_eq!(n.owner, wallet, LimitsError::AuthorityChanged);
                (t.amount, n)
            }
            (Some(_), None) => return err!(LimitsError::AccountClosed),
            (None, Some(n)) if n.owner == wallet => (0, n),
            (None, _) => continue, // created for someone else, or still empty
        };
        require!(!is.delegate && !is.close_authority, LimitsError::DelegateSet);
        let delta = is.amount as i128 - was as i128;
        if delta < 0 && !fell.contains(&is.mint) {
            fell.push(is.mint);
        }
        if delta > 0 && !rose.contains(&is.mint) {
            rose.push(is.mint);
        }
        if g.counts(&is.mint) {
            if delta < 0 { out -= delta } else { back += delta }
        }
    }
    // If anything left the wallet, something else came back to it.
    require!(fell.is_empty() || rose.iter().any(|m| !fell.contains(m)), LimitsError::NothingBack);

    // The caps, on what actually left.
    let spent = (out - back).max(0);
    let spent = u64::try_from(spent).map_err(|_| error!(LimitsError::Overflow))?;
    let now = Clock::get()?.unix_timestamp;
    let g = &mut ctx.accounts.agent_state;
    if spent > 0 {
        require!(spent <= g.per_bet_cap, LimitsError::OverPerBetCap);
        if now >= g.window_start.saturating_add(WINDOW_SECS) {
            g.window_start = now;
            g.spent_in_window = 0;
        }
        let after = g.spent_in_window.checked_add(spent).ok_or(LimitsError::Overflow)?;
        require!(after <= g.daily_cap, LimitsError::OverDailyBudget);
        g.spent_in_window = after;
        g.staked = g.staked.saturating_add(spent);
    }
    g.bets = g.bets.saturating_add(1);
    emit!(AgentBetPlaced {
        owner: g.owner,
        wallet,
        venue,
        spent,
        received: u64::try_from((back - out).max(0)).unwrap_or(u64::MAX),
        spent_in_window: g.spent_in_window,
        daily_cap: g.daily_cap,
        bets: g.bets,
    });
    Ok(())
}

/// The owner takes tokens out of the agent's wallet, to a token account the owner holds. Works for
/// any token (stablecoins and positions) on either token program; a token with a transfer hook
/// passes the hook's accounts as remaining accounts.
pub fn withdraw_token<'info>(ctx: Context<'_, '_, 'info, 'info, WithdrawToken<'info>>, amount: u64, decimals: u8) -> Result<()> {
    require!(amount > 0, LimitsError::ZeroAmount);
    let tp = ctx.accounts.token_program.key();
    require!(tp == TOKEN || tp == TOKEN_2022, LimitsError::NotAToken);
    let to = read_tok(&ctx.accounts.to).ok_or(error!(LimitsError::NotAToken))?;
    require_keys_eq!(to.owner, ctx.accounts.owner.key(), LimitsError::NotTheOwner);
    let wallet = ctx.accounts.wallet.key();
    let mut metas = vec![
        AccountMeta::new(ctx.accounts.from.key(), false),
        AccountMeta::new_readonly(ctx.accounts.mint.key(), false),
        AccountMeta::new(ctx.accounts.to.key(), false),
        AccountMeta::new_readonly(wallet, true),
    ];
    metas.extend(ctx.remaining_accounts.iter().map(|a| AccountMeta { pubkey: a.key(), is_signer: false, is_writable: a.is_writable }));
    let mut data = vec![12u8]; // TransferChecked
    data.extend_from_slice(&amount.to_le_bytes());
    data.push(decimals);
    let ix = Instruction { program_id: tp, accounts: metas, data };
    let mut infos = vec![
        ctx.accounts.from.to_account_info(),
        ctx.accounts.mint.to_account_info(),
        ctx.accounts.to.to_account_info(),
        ctx.accounts.wallet.to_account_info(),
        ctx.accounts.token_program.to_account_info(),
    ];
    infos.extend(ctx.remaining_accounts.iter().cloned());
    let state_key = ctx.accounts.agent_state.key();
    let seeds: &[&[u8]] = &[b"wallet", state_key.as_ref(), &[ctx.accounts.agent_state.wallet_bump]];
    invoke_signed(&ix, &infos, &[seeds])?;
    emit!(AgentWithdrew { owner: ctx.accounts.owner.key(), mint: ctx.accounts.mint.key(), amount });
    Ok(())
}

/// The owner takes SOL out of the agent's wallet.
pub fn withdraw_sol(ctx: Context<WithdrawSol>, lamports: u64) -> Result<()> {
    require!(lamports > 0, LimitsError::ZeroAmount);
    let state_key = ctx.accounts.agent_state.key();
    let seeds: &[&[u8]] = &[b"wallet", state_key.as_ref(), &[ctx.accounts.agent_state.wallet_bump]];
    invoke_signed(
        &system_instruction::transfer(&ctx.accounts.wallet.key(), &ctx.accounts.owner.key(), lamports),
        &[ctx.accounts.wallet.to_account_info(), ctx.accounts.owner.to_account_info(), ctx.accounts.system_program.to_account_info()],
        &[seeds],
    )?;
    Ok(())
}

// ── accounts ────────────────────────────────────────────────────────────────────────────────────

#[derive(Accounts)]
pub struct OpenAgent<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    /// CHECK: only its key is stored, as the one key allowed to bet.
    pub agent: UncheckedAccount<'info>,
    #[account(init, payer = owner, space = 8 + AgentState::INIT_SPACE, seeds = [b"agent", owner.key().as_ref()], bump)]
    pub agent_state: Account<'info, AgentState>,
    /// CHECK: the wallet address, derived here; it holds nothing yet.
    #[account(seeds = [b"wallet", agent_state.key().as_ref()], bump)]
    pub wallet: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AgentOwner<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner @ LimitsError::NotTheOwner, seeds = [b"agent", owner.key().as_ref()], bump = agent_state.bump)]
    pub agent_state: Account<'info, AgentState>,
}

#[derive(Accounts)]
pub struct AgentBet<'info> {
    pub agent: Signer<'info>,
    #[account(mut, has_one = agent @ LimitsError::NotTheAgent, seeds = [b"agent", agent_state.owner.as_ref()], bump = agent_state.bump)]
    pub agent_state: Account<'info, AgentState>,
    /// CHECK: the program's wallet for this agent, by its seeds.
    #[account(mut, seeds = [b"wallet", agent_state.key().as_ref()], bump = agent_state.wallet_bump)]
    pub wallet: UncheckedAccount<'info>,
    /// CHECK: must be an allowed venue, checked in the instruction.
    pub venue: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct WithdrawToken<'info> {
    pub owner: Signer<'info>,
    #[account(has_one = owner @ LimitsError::NotTheOwner, seeds = [b"agent", owner.key().as_ref()], bump = agent_state.bump)]
    pub agent_state: Account<'info, AgentState>,
    /// CHECK: the program's wallet for this agent, by its seeds; it signs the transfer.
    #[account(seeds = [b"wallet", agent_state.key().as_ref()], bump = agent_state.wallet_bump)]
    pub wallet: UncheckedAccount<'info>,
    /// CHECK: the wallet's token account; the token program checks the wallet is its authority.
    #[account(mut)]
    pub from: UncheckedAccount<'info>,
    /// CHECK: the token program checks it matches both accounts.
    pub mint: UncheckedAccount<'info>,
    /// CHECK: read here: must be a token account the owner holds.
    #[account(mut)]
    pub to: UncheckedAccount<'info>,
    /// CHECK: the classic token program or Token-2022, checked in the instruction.
    pub token_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct WithdrawSol<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(has_one = owner @ LimitsError::NotTheOwner, seeds = [b"agent", owner.key().as_ref()], bump = agent_state.bump)]
    pub agent_state: Account<'info, AgentState>,
    /// CHECK: the program's wallet for this agent, by its seeds; it signs the transfer.
    #[account(mut, seeds = [b"wallet", agent_state.key().as_ref()], bump = agent_state.wallet_bump)]
    pub wallet: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

// ── events: the receipts anyone can read from the chain ────────────────────────────────────────

#[event]
pub struct AgentSet {
    pub owner: Pubkey,
    pub agent: Pubkey,
    pub wallet: Pubkey,
    pub daily_cap: u64,
    pub per_bet_cap: u64,
}

#[event]
pub struct AgentBetPlaced {
    pub owner: Pubkey,
    pub wallet: Pubkey,
    pub venue: Pubkey,
    pub spent: u64,
    pub received: u64,
    pub spent_in_window: u64,
    pub daily_cap: u64,
    pub bets: u64,
}

#[event]
pub struct AgentRevoked {
    pub owner: Pubkey,
}

#[event]
pub struct AgentWithdrew {
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
}
