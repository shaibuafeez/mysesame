#!/bin/sh
# Sets up live rooms for the deployed site. Run it yourself in a terminal (it asks for two values):
#   sh scripts/live-setup.sh
# Before: the room server is deployed (cd infra/live-worker && npx wrangler deploy), and you have a
# Cloudflare Realtime app (dashboard > Realtime > Serverless SFU > Create).
# It sets LIVE_KEY (a fresh random secret) on the room server and on Vercel production, and the
# Realtime app id and secret on the room server. Nothing is printed.
set -e
cd "$(dirname "$0")/.."
KEY=$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")
( cd infra/live-worker && printf %s "$KEY" | npx wrangler secret put LIVE_KEY >/dev/null ) && echo "set LIVE_KEY on the room server"
printf %s "$KEY" | vercel env add LIVE_KEY production >/dev/null 2>&1 && echo "set LIVE_KEY on Vercel" || echo "LIVE_KEY already on Vercel (remove it there first to replace)"
printf "Realtime app id: "; read -r APP
printf "Realtime app secret: "; stty -echo; read -r SEC; stty echo; echo
( cd infra/live-worker && printf %s "$APP" | npx wrangler secret put REALTIME_SFU_APP_ID >/dev/null && printf %s "$SEC" | npx wrangler secret put REALTIME_SFU_APP_SECRET >/dev/null ) && echo "set the Realtime keys on the room server"
echo "Done. Redeploy the site so it picks up LIVE_KEY."
