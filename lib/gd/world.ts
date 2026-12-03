// World ID settings. Verification is on when all four are set (the app and RP come from World's
// Developer Portal; the signing key is a server-only secret). Off, going live is open to anyone.

export const WORLD = {
  appId: process.env.NEXT_PUBLIC_WORLD_APP_ID || '',
  rpId: process.env.WORLD_RP_ID || '',
  action: process.env.NEXT_PUBLIC_WORLD_ACTION || 'go-live',
  environment: (process.env.NEXT_PUBLIC_WORLD_ENV === 'staging' ? 'staging' : 'production') as 'production' | 'staging',
};
export const worldOn = () => !!(WORLD.appId && WORLD.rpId && process.env.WORLD_RP_SIGNING_KEY);
/** In the browser: whether verification is set up (only the public app id is visible there). */
export const worldOnClient = !!process.env.NEXT_PUBLIC_WORLD_APP_ID;
