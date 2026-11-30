#!/bin/sh
# Copies the site's keys from .env.local into Vercel production, without printing them, and creates
# the agents' encryption key (a fresh random value; keep it, it decrypts agent keys).
# Run from the project folder: sh scripts/env-to-vercel.sh
cd "$(dirname "$0")/.." || exit 1
for k in NEXT_PUBLIC_PRIVY_APP_ID PRIVY_APP_SECRET JUPITER_API_KEY NEXT_PUBLIC_SOLANA_RPC_URL DEEPSEEK_API_KEY; do
  v=$(grep "^$k=" .env.local | head -1 | cut -d= -f2- | sed 's/^"//;s/"$//')
  if [ -n "$v" ]; then
    printf %s "$v" | vercel env add "$k" production >/dev/null 2>&1 && echo "set $k" || echo "could not set $k (already there?)"
  fi
done
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | vercel env add AGENT_KEYS_SECRET production >/dev/null 2>&1 \
  && echo "set AGENT_KEYS_SECRET" || echo "could not set AGENT_KEYS_SECRET (already there?)"
