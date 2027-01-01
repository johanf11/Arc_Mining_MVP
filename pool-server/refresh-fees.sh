#!/usr/bin/env bash
# Apply the dated fee schedule to both ratum-prime instances.
# Safe to rerun. Restarts a pool only when its fee-bps changed.
set -euo pipefail

CONFIG_DIR="${CONFIG_DIR:-/etc/arc-pool}"
PYTHON="${ARC_POOL_PYTHON:-/opt/arc-pool/venv/bin/python}"
SCHEDULE="${ARC_FEE_SCHEDULE_PATH:-$CONFIG_DIR/fee-schedule.json}"

if [[ ! -x "$PYTHON" ]]; then
  PYTHON="$(command -v python3)"
fi

export ARC_FEE_SCHEDULE_PATH="$SCHEDULE"
datum_bps="$("$PYTHON" /opt/arc-pool/fee_policy.py datum-bps)"
hosted_bps="$("$PYTHON" /opt/arc-pool/fee_policy.py hosted-bps)"

apply_fee() {
  local conf="$1"
  local want="$2"
  local unit="$3"
  [[ -f "$conf" ]] || return 0
  local have
  have="$(awk -F'= ' '/^fee-bps/ {print $2}' "$conf" | tr -d ' ')"
  if [[ "$have" == "$want" ]]; then
    echo "[refresh-fees] ${unit} already at ${want} bps"
    return 0
  fi
  sed -i "s/^fee-bps = .*/fee-bps = ${want}/" "$conf"
  echo "[refresh-fees] ${unit} fee-bps ${have} -> ${want}"
  if command -v systemctl >/dev/null 2>&1 && systemctl is-enabled --quiet "$unit" 2>/dev/null; then
    systemctl restart "$unit"
  fi
}

apply_fee "$CONFIG_DIR/ratum.toml" "$datum_bps" "arc-ratum-prime.service"
apply_fee "$CONFIG_DIR/ratum-hosted.toml" "$hosted_bps" "arc-ratum-prime-hosted.service"
