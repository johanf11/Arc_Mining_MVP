#!/usr/bin/env bash
# Wait until Knots RPC cookie exists and getblockchaininfo answers.
set -euo pipefail

COOKIE="${KNOTS_RPC_COOKIE:-/var/lib/arc-pool/knots/.cookie}"
CLI="${BITCOIN_CLI:-/usr/local/bin/bitcoin-cli}"
DATADIR="${KNOTS_DATADIR:-/var/lib/arc-pool/knots}"
CONF="${KNOTS_CONF:-/var/lib/arc-pool/knots/bitcoin.conf}"

for _ in $(seq 1 90); do
  if [[ -f "$COOKIE" ]] && "$CLI" -datadir="$DATADIR" -conf="$CONF" getblockchaininfo >/dev/null 2>&1; then
    exit 0
  fi
  sleep 2
done

echo "Knots RPC did not become ready (cookie=${COOKIE})" >&2
exit 1
