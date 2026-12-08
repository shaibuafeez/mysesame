// Bet from X: the settings. Everything is off until the X developer app's keys are set.
//   X_CLIENT_ID       the X developer app's OAuth 2.0 client id (required)
//   X_CLIENT_SECRET   its client secret, when the app is a "confidential client" (optional)
//   X_RELAY_HANDLE    the X account people reply to, without the @ (required), e.g. mysesame
//   X_ADMIN_KEY       a long random string; whoever has it can sign the relay account in (required)
import 'server-only';

export const X = {
  clientId: process.env.X_CLIENT_ID ?? '',
  clientSecret: process.env.X_CLIENT_SECRET ?? '',
  relayHandle: (process.env.X_RELAY_HANDLE ?? '').replace(/^@/, ''),
  adminKey: process.env.X_ADMIN_KEY ?? '',
};
export const xOn = () => !!(X.clientId && X.relayHandle);
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://mysesame.app').replace(/\/$/, '');
export const CALLBACK = `${SITE}/api/x/callback`;
