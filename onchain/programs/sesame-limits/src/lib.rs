//! Sesame Limits: the agent's spending limits, enforced by Solana.
//!
//! A person gives Sesame's betting agent money to bet with. The money never sits with the agent:
//! it sits in a vault this program owns. The agent can only ask the program to release a stake into
//! its betting pocket, and the program refuses unless all of these hold:
//!
//!   - the allowance is not revoked;
//!   - the stake is at most the per-bet cap;
//!   - the stakes released in the current 24-hour window stay within the daily budget;
//!   - the money goes to the pocket the person named, and nowhere else.
//!
//! The person (the owner) can change the caps, take money back, or revoke at any time; revoking also
//! sends everything in the vault back to them in the same instruction.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{allocate, assign, create_account, transfer as sol_transfer, Allocate, Assign, CreateAccount, Transfer as SolTransfer};
use anchor_spl::token::{self, InitializeAccount3, Mint, Token, TokenAccount, Transfer};

declare_id!("9kx41qBz6YGCNFrVMkLTEG5ge4Ea4wP2p6M2boauSrFq");

/// The budget window: 24 hours from the first stake after the previous window ended.
pub const WINDOW_SECS: i64 = 24 * 60 * 60;
/// Size of an SPL token account.
pub const TOKEN_ACCOUNT_LEN: usize = 165;

#[program]
pub mod sesame_limits {
    use super::*;

    /// The owner opens an allowance for an agent: who the agent is, the only token account it may
    /// be paid into (its pocket), and the two caps. Creates the program-owned vault.
    pub fn open(ctx: Context<Open>, daily_cap: u64, per_bet_cap: u64) -> Result<()> {
        check_caps(daily_cap, per_bet_cap)?;
        let a = &mut ctx.accounts.allowance;
        a.owner = ctx.accounts.owner.key();
        a.agent = ctx.accounts.agent.key();
        a.pocket = ctx.accounts.pocket.key();
        a.mint = ctx.accounts.mint.key();
        a.daily_cap = daily_cap;
        a.per_bet_cap = per_bet_cap;
        a.spent_in_window = 0;
        a.window_start = Clock::get()?.unix_timestamp;
        a.revoked = false;
        a.bump = ctx.bumps.allowance;
        a.vault_bump = ctx.bumps.vault;
        let (owner, agent) = (a.owner, a.agent);

        // The vault: an SPL token account at a PDA of this program, whose authority is the allowance.
        // If someone sent lamports to the vault address first (which would make a plain create fail),
        // top it up to rent-exempt, then allocate and assign it instead.
        let allowance_key = ctx.accounts.allowance.key();
        let vault_seeds: &[&[u8]] = &[b"vault", allowance_key.as_ref(), &[ctx.bumps.vault]];
        let sys = ctx.accounts.system_program.to_account_info();
        let (payer, vault) = (ctx.accounts.owner.to_account_info(), ctx.accounts.vault.to_account_info());
        let need = Rent::get()?.minimum_balance(TOKEN_ACCOUNT_LEN);
        let token_program_id = ctx.accounts.token_program.key();
        if vault.lamports() == 0 {
            create_account(
                CpiContext::new_with_signer(sys, CreateAccount { from: payer, to: vault }, &[vault_seeds]),
                need,
                TOKEN_ACCOUNT_LEN as u64,
                &token_program_id,
            )?;
        } else {
            let top = need.saturating_sub(vault.lamports());
            if top > 0 {
                sol_transfer(CpiContext::new(sys.clone(), SolTransfer { from: payer, to: vault.clone() }), top)?;
            }
            allocate(CpiContext::new_with_signer(sys.clone(), Allocate { account_to_allocate: vault.clone() }, &[vault_seeds]), TOKEN_ACCOUNT_LEN as u64)?;
            assign(CpiContext::new_with_signer(sys, Assign { account_to_assign: vault }, &[vault_seeds]), &token_program_id)?;
        }
        token::initialize_account3(CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            InitializeAccount3 {
                account: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.mint.to_account_info(),
                authority: ctx.accounts.allowance.to_account_info(),
            },
        ))?;
        emit!(LimitsSet { owner, agent, daily_cap, per_bet_cap });
        Ok(())
    }

    /// The owner points the allowance at a new agent and pocket (a fresh agent after a reset) and
    /// sets the caps. Clears a revoke and starts a new window.
    pub fn reset(ctx: Context<Reset>, daily_cap: u64, per_bet_cap: u64) -> Result<()> {
        check_caps(daily_cap, per_bet_cap)?;
        require_keys_eq!(ctx.accounts.pocket.mint, ctx.accounts.allowance.mint, LimitsError::WrongMint);
        let a = &mut ctx.accounts.allowance;
        a.agent = ctx.accounts.agent.key();
        a.pocket = ctx.accounts.pocket.key();
        a.daily_cap = daily_cap;
        a.per_bet_cap = per_bet_cap;
        a.spent_in_window = 0;
        a.window_start = Clock::get()?.unix_timestamp;
        a.revoked = false;
        emit!(LimitsSet { owner: a.owner, agent: a.agent, daily_cap, per_bet_cap });
        Ok(())
    }

    /// The owner changes the caps. Lowering the daily budget below what is already spent in this
    /// window simply stops further stakes until the window ends.
    pub fn set_limits(ctx: Context<OwnerOnly>, daily_cap: u64, per_bet_cap: u64) -> Result<()> {
        check_caps(daily_cap, per_bet_cap)?;
        let a = &mut ctx.accounts.allowance;
        a.daily_cap = daily_cap;
        a.per_bet_cap = per_bet_cap;
        a.revoked = false;
        emit!(LimitsSet { owner: a.owner, agent: a.agent, daily_cap, per_bet_cap });
        Ok(())
    }

    /// The agent asks for a stake. Refused unless every limit holds; on success the stake moves from
    /// the vault to the agent's pocket, and the pocket places the bet.
    pub fn spend(ctx: Context<Spend>, amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let a = &mut ctx.accounts.allowance;
        require!(!a.revoked, LimitsError::Revoked);
        require!(amount > 0, LimitsError::ZeroAmount);
        require!(amount <= a.per_bet_cap, LimitsError::OverPerBetCap);
        if now >= a.window_start.saturating_add(WINDOW_SECS) {
            a.window_start = now;
            a.spent_in_window = 0;
        }
        let after = a.spent_in_window.checked_add(amount).ok_or(LimitsError::Overflow)?;
        require!(after <= a.daily_cap, LimitsError::OverDailyBudget);
        a.spent_in_window = after;
        let (owner, bump, daily_cap, window_start) = (a.owner, a.bump, a.daily_cap, a.window_start);

        let seeds: &[&[u8]] = &[b"allowance", owner.as_ref(), &[bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.pocket.to_account_info(),
                    authority: ctx.accounts.allowance.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        emit!(Spent { owner, amount, spent_in_window: after, daily_cap, window_start });
        Ok(())
    }

    /// The owner takes money back out of the vault, without changing the limits.
    pub fn withdraw(ctx: Context<OwnerMove>, amount: u64) -> Result<()> {
        require!(amount > 0, LimitsError::ZeroAmount);
        pay_owner(&ctx, amount)
    }

    /// The owner revokes the agent: no more stakes, and everything in the vault comes back now.
    pub fn revoke(ctx: Context<OwnerMove>) -> Result<()> {
        ctx.accounts.allowance.revoked = true;
        let balance = ctx.accounts.vault.amount;
        if balance > 0 {
            pay_owner(&ctx, balance)?;
        }
        emit!(Revoked { owner: ctx.accounts.allowance.owner, returned: balance });
        Ok(())
    }
}

fn check_caps(daily_cap: u64, per_bet_cap: u64) -> Result<()> {
    require!(per_bet_cap > 0 && per_bet_cap <= daily_cap, LimitsError::BadLimits);
    Ok(())
}

fn pay_owner(ctx: &Context<OwnerMove>, amount: u64) -> Result<()> {
    let a = &ctx.accounts.allowance;
    let seeds: &[&[u8]] = &[b"allowance", a.owner.as_ref(), &[a.bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.to.to_account_info(),
                authority: ctx.accounts.allowance.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )
}

#[account]
#[derive(InitSpace)]
pub struct Allowance {
    /// The person; the only key that can change limits, withdraw or revoke.
    pub owner: Pubkey,
    /// The agent's key; the only key that can ask for a stake.
    pub agent: Pubkey,
    /// The agent's betting pocket (a token account): the only place a stake can go.
    pub pocket: Pubkey,
    /// The token the budget is in (USDC).
    pub mint: Pubkey,
    /// Most the agent can stake in one 24-hour window, in the token's smallest unit.
    pub daily_cap: u64,
    /// Most on any single stake.
    pub per_bet_cap: u64,
    /// Staked so far in the current window.
    pub spent_in_window: u64,
    /// When the current window began (unix seconds).
    pub window_start: i64,
    pub revoked: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

#[derive(Accounts)]
pub struct Open<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    /// CHECK: any key; it can only ever sign `spend`, which the limits bound.
    pub agent: UncheckedAccount<'info>,
    #[account(init, payer = owner, space = 8 + Allowance::INIT_SPACE, seeds = [b"allowance", owner.key().as_ref()], bump)]
    pub allowance: Account<'info, Allowance>,
    /// CHECK: created in `open` as an SPL token account owned by the token program, authority = allowance.
    #[account(mut, seeds = [b"vault", allowance.key().as_ref()], bump)]
    pub vault: UncheckedAccount<'info>,
    #[account(constraint = pocket.mint == mint.key() @ LimitsError::WrongMint)]
    pub pocket: Account<'info, TokenAccount>,
    pub mint: Account<'info, Mint>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Reset<'info> {
    pub owner: Signer<'info>,
    /// CHECK: any key; it can only ever sign `spend`, which the limits bound.
    pub agent: UncheckedAccount<'info>,
    #[account(mut, has_one = owner, seeds = [b"allowance", owner.key().as_ref()], bump = allowance.bump)]
    pub allowance: Account<'info, Allowance>,
    pub pocket: Account<'info, TokenAccount>,
}

#[derive(Accounts)]
pub struct OwnerOnly<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, seeds = [b"allowance", owner.key().as_ref()], bump = allowance.bump)]
    pub allowance: Account<'info, Allowance>,
}

#[derive(Accounts)]
pub struct Spend<'info> {
    pub agent: Signer<'info>,
    #[account(mut, has_one = agent @ LimitsError::NotTheAgent, has_one = pocket @ LimitsError::NotThePocket,
        seeds = [b"allowance", allowance.owner.as_ref()], bump = allowance.bump)]
    pub allowance: Account<'info, Allowance>,
    #[account(mut, seeds = [b"vault", allowance.key().as_ref()], bump = allowance.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut)]
    pub pocket: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct OwnerMove<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, seeds = [b"allowance", owner.key().as_ref()], bump = allowance.bump)]
    pub allowance: Account<'info, Allowance>,
    #[account(mut, seeds = [b"vault", allowance.key().as_ref()], bump = allowance.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    /// Where the money goes back to: a token account of the same mint that the owner controls.
    #[account(mut, constraint = to.mint == allowance.mint @ LimitsError::WrongMint, constraint = to.owner == owner.key() @ LimitsError::NotTheOwner)]
    pub to: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct LimitsSet {
    pub owner: Pubkey,
    pub agent: Pubkey,
    pub daily_cap: u64,
    pub per_bet_cap: u64,
}

#[event]
pub struct Spent {
    pub owner: Pubkey,
    pub amount: u64,
    pub spent_in_window: u64,
    pub daily_cap: u64,
    pub window_start: i64,
}

#[event]
pub struct Revoked {
    pub owner: Pubkey,
    pub returned: u64,
}

#[error_code]
pub enum LimitsError {
    #[msg("The per-bet cap must be above zero and no more than the daily budget.")]
    BadLimits,
    #[msg("The owner has revoked this agent.")]
    Revoked,
    #[msg("The amount must be above zero.")]
    ZeroAmount,
    #[msg("Over the per-bet cap.")]
    OverPerBetCap,
    #[msg("Over today's budget.")]
    OverDailyBudget,
    #[msg("Amount overflow.")]
    Overflow,
    #[msg("Wrong token.")]
    WrongMint,
    #[msg("Only the agent can ask for a stake.")]
    NotTheAgent,
    #[msg("Stakes can only go to the agent's pocket.")]
    NotThePocket,
    #[msg("Money can only go back to the owner.")]
    NotTheOwner,
}
