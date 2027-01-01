#!/usr/bin/env bash
# Basic pool-host health: tip age, IBD %, ratum-prime, disk.
set -euo pipefail

DRY_RUN=false
DATADIR="${KNOTS_DATADIR:-/var/lib/arc-pool/knots}"
CONF="${KNOTS_CONF:-/var/lib/arc-pool/knots/bitcoin.conf}"
CLI="${BITCOIN_CLI:-/usr/local/bin/bitcoin-cli}"
STATS_URL="${RATUM_PRIME_STATS_URL:-http://127.0.0.1:7153/stats.json}"
API_URL="${ARC_POOL_HEALTH_URL:-http://127.0.0.1:8080/api/health}"
DISK_PATH="${ARC_POOL_DISK_PATH:-/var/lib/arc-pool}"
TIP_MAX_AGE_SEC="${TIP_MAX_AGE_SEC:-1800}"
DISK_WARN_PCT="${DISK_WARN_PCT:-80}"

if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=true
fi

fail=0
note() { printf '%s\n' "$*"; }
bad() { printf 'FAIL: %s\n' "$*"; fail=1; }

if [[ "$DRY_RUN" == "true" ]]; then
  note "health-check dry-run"
  note "  tip age"
  note "  IBD %"
  note "  ratum-prime up"
  note "  hosted gateway"
  note "  disk %"
  exit 0
fi

disk_pct="$(df -P "$DISK_PATH" | awk 'NR==2 {gsub("%","",$5); print $5}')"
note "disk %: ${disk_pct} on ${DISK_PATH}"
if [[ "${disk_pct:-0}" -ge "$DISK_WARN_PCT" ]]; then
  bad "disk usage ${disk_pct}% >= ${DISK_WARN_PCT}%"
fi

if "$CLI" -datadir="$DATADIR" -conf="$CONF" getblockchaininfo >/tmp/arc-health-chain.json 2>/dev/null; then
  blocks="$(jq -r '.blocks' /tmp/arc-health-chain.json)"
  headers="$(jq -r '.headers' /tmp/arc-health-chain.json)"
  ibd="$(jq -r '.initialblockdownload' /tmp/arc-health-chain.json)"
  progress="$(jq -r '.verificationprogress' /tmp/arc-health-chain.json)"
  ibd_pct="$(python3 -c "print(round(float('${progress}') * 100.0, 2))")"
  best_hash="$("$CLI" -datadir="$DATADIR" -conf="$CONF" getbestblockhash)"
  tip_time="$("$CLI" -datadir="$DATADIR" -conf="$CONF" getblockheader "$best_hash" | jq -r '.time')"
  now="$(date +%s)"
  tip_age=$((now - tip_time))
  note "IBD %: ${ibd_pct} (blocks=${blocks} headers=${headers} ibd=${ibd})"
  note "tip age: ${tip_age}s"
  if [[ "$ibd" != "true" && "$tip_age" -gt "$TIP_MAX_AGE_SEC" ]]; then
    bad "tip age ${tip_age}s > ${TIP_MAX_AGE_SEC}s"
  fi
else
  bad "Knots RPC is not answering"
fi

if curl -fsS --max-time 3 "$STATS_URL" >/tmp/arc-health-stats.json 2>/dev/null; then
  note "ratum-prime up: yes"
else
  if systemctl is-active --quiet arc-ratum-prime.service 2>/dev/null; then
    bad "ratum-prime service is active but stats.json did not answer"
  else
    note "ratum-prime up: no (expected until Knots is synced and PAYOUT_ADDRESS is set)"
  fi
fi

if curl -fsS --max-time 3 "${RATUM_PRIME_HOSTED_STATS_URL:-http://127.0.0.1:7155/stats.json}" >/dev/null 2>&1; then
  note "hosted ratum-prime up: yes"
else
  note "hosted ratum-prime up: no"
fi

if systemctl is-active --quiet arc-gateway-standard.service 2>/dev/null; then
  note "hosted gateway arc-standard: active"
else
  note "hosted gateway arc-standard: inactive"
fi

if curl -fsS --max-time 3 "$API_URL" >/dev/null 2>&1; then
  note "telemetry API: healthy"
else
  bad "telemetry API ${API_URL} did not answer"
fi

exit "$fail"
