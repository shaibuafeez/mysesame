// Solana mainnet constants for Sesame.
//
// The venue is Jupiter's Prediction API. It routes Bitcoin up/down rounds from two places:
// Jupiter Forecast (provider "bisonfi"), Solana's own onchain rounds settled on Chainlink, and
// Polymarket's rounds, which Jupiter fills through its keeper network. Either way the person's
// own wallet signs, and the position is theirs.

export const SOLANA_CHAIN = 'solana:mainnet' as const;
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDC_DECIMALS = 6;

export const JUP_PREDICTION = 'https://api.jup.ag/prediction/v1';
export const JUP_SWAP = 'https://api.jup.ag/swap/v2';

/** Jupiter's Prediction API refuses orders under $5 (and over $250 on Forecast). */
export const MIN_BET_USD = 5;
export const MAX_BET_USD = 250;

/** Pyth BTC/USD, read in the browser for the live line. Settlement is Chainlink's BTC/USD stream. */
export const PYTH_BTC_FEED = 'e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43';
export const HERMES = 'https://hermes.pyth.network';

export const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

export const txUrl = (sig: string) => `https://solscan.io/tx/${sig}`;
export const addrUrl = (a: string) => `https://solscan.io/account/${a}`;
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
