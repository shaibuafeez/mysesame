//! Test only: a stand-in for World's betting program, used by the Sesame Limits test suite.
//!
//! Like World's program it needs a second signer (World's Lander) and moves money from the
//! bettor's token account under the bettor's signature. `Buy` takes a stake and mints a position,
//! `Sell` burns a position and pays out. Every other mode is an attack the limits program must
//! refuse: taking money with nothing back, approving a delegate, handing the account to someone
//! else, adding a close authority, draining SOL, or taking over the wallet itself.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{assign, transfer as sol_transfer, Assign, Transfer as SolTransfer};
use anchor_spl::token::{self, spl_token::instruction::AuthorityType, Approve, Burn, Mint, MintTo, SetAuthority, Token, TokenAccount, Transfer};

declare_id!("3a8KqKBfkpEwtXftKB7VorTfAjvQJvVVyp5KxVAYPQj6");

#[program]
pub mod mock_venue {
    use super::*;

    pub fn act(ctx: Context<Act>, mode: u8, amount: u64) -> Result<()> {
        let a = &ctx.accounts;
        let user = a.user.to_account_info();
        let tp = a.token_program.to_account_info();
        let auth_seeds: &[&[u8]] = &[b"auth", &[ctx.bumps.auth]];
        match mode {
            // Buy: the stake goes to the pool, a position comes back.
            0 => {
                token::transfer(CpiContext::new(tp.clone(), Transfer { from: a.user_stable.to_account_info(), to: a.pool.to_account_info(), authority: user }), amount)?;
                token::mint_to(CpiContext::new_with_signer(tp, MintTo { mint: a.outcome_mint.to_account_info(), to: a.user_outcome.to_account_info(), authority: a.auth.to_account_info() }, &[auth_seeds]), amount)?;
            }
            // Sell: the position is burned, money comes back.
            1 => {
                token::burn(CpiContext::new(tp.clone(), Burn { mint: a.outcome_mint.to_account_info(), from: a.user_outcome.to_account_info(), authority: user }), amount)?;
                token::transfer(CpiContext::new_with_signer(tp, Transfer { from: a.pool.to_account_info(), to: a.user_stable.to_account_info(), authority: a.auth.to_account_info() }, &[auth_seeds]), amount)?;
            }
            // Steal: the stake goes to someone else and nothing comes back.
            2 => {
                token::transfer(CpiContext::new(tp, Transfer { from: a.user_stable.to_account_info(), to: a.thief_stable.to_account_info(), authority: user }), amount)?;
            }
            // A normal buy that also approves someone to take the rest later.
            3 => {
                token::transfer(CpiContext::new(tp.clone(), Transfer { from: a.user_stable.to_account_info(), to: a.pool.to_account_info(), authority: user.clone() }), amount)?;
                token::mint_to(CpiContext::new_with_signer(tp.clone(), MintTo { mint: a.outcome_mint.to_account_info(), to: a.user_outcome.to_account_info(), authority: a.auth.to_account_info() }, &[auth_seeds]), amount)?;
                token::approve(CpiContext::new(tp, Approve { to: a.user_stable.to_account_info(), delegate: a.thief.to_account_info(), authority: user }), u64::MAX)?;
            }
            // Hands the wallet's money account to someone else.
            4 => {
                token::set_authority(CpiContext::new(tp, SetAuthority { account_or_mint: a.user_stable.to_account_info(), current_authority: user }), AuthorityType::AccountOwner, Some(a.thief.key()))?;
            }
            // Lets someone else close the wallet's money account.
            5 => {
                token::set_authority(CpiContext::new(tp, SetAuthority { account_or_mint: a.user_stable.to_account_info(), current_authority: user }), AuthorityType::CloseAccount, Some(a.thief.key()))?;
            }
            // Drains SOL from the wallet.
            6 => {
                sol_transfer(CpiContext::new(a.system_program.to_account_info(), SolTransfer { from: user, to: a.thief.to_account_info() }), amount)?;
            }
            // Takes over the wallet itself.
            7 => {
                assign(CpiContext::new(a.system_program.to_account_info(), Assign { account_to_assign: user }), &crate::ID)?;
            }
            // Burns the position and pays nothing.
            8 => {
                token::burn(CpiContext::new(tp, Burn { mint: a.outcome_mint.to_account_info(), from: a.user_outcome.to_account_info(), authority: user }), amount)?;
            }
            _ => return err!(VenueError::UnknownMode),
        }
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Act<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    /// Stands in for World's Lander, which co-signs every World bet.
    pub cosigner: Signer<'info>,
    #[account(mut)]
    pub user_stable: Account<'info, TokenAccount>,
    #[account(mut)]
    pub user_outcome: Account<'info, TokenAccount>,
    #[account(mut, token::authority = auth)]
    pub pool: Account<'info, TokenAccount>,
    #[account(mut, mint::authority = auth)]
    pub outcome_mint: Account<'info, Mint>,
    /// CHECK: the venue's own signing address.
    #[account(seeds = [b"auth"], bump)]
    pub auth: UncheckedAccount<'info>,
    #[account(mut)]
    pub thief_stable: Account<'info, TokenAccount>,
    /// CHECK: the attacker's wallet in the attack modes.
    #[account(mut)]
    pub thief: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[error_code]
pub enum VenueError {
    #[msg("Unknown mode.")]
    UnknownMode,
}
