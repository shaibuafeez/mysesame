#!/bin/sh
# Turns on the camera relay for live rooms: sets the Cloudflare Realtime app id and token on the
# sesame-live worker. Copy the app token first (Cloudflare dashboard, Realtime, your app), then run:
#   sh scripts/set-live-secrets.sh
# The token is read from the clipboard and never printed.
set -e
cd "$(dirname "$0")/../infra/live-worker"
# The 64-character token, picked out of whatever was copied (the whole message is fine).
TOKEN="$(pbpaste | grep -oE '[0-9a-fA-F]{64}' | head -1)"
if [ -z "$TOKEN" ]; then echo "No 64-character token on the clipboard. Copy the message with the token in it, then run this again."; exit 1; fi
printf '%s' 'd441dea58bfdff0e971d4cf957778534' | npx wrangler secret put REALTIME_SFU_APP_ID
printf '%s' "$TOKEN" | npx wrangler secret put REALTIME_SFU_APP_SECRET
echo "Done: the camera relay is set. Tell Claude to confirm."
