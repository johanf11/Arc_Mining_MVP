#!/usr/bin/env bash
# Idempotent AWS Lightsail provisioner for the Arc Pool MVP.
# Loads owner inputs from an env file, then runs setup-pool.sh.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DRY_RUN=false
ENV_FILE="${SCRIPT_DIR}/lightsail.env"

usage() {
  cat <<'EOF'
Usage: sudo ./provision-lightsail.sh [--env path] [--dry-run]

Lightsail firewall (IPv4) to open:
  22/tcp    SSH
  80/tcp    Let's Encrypt HTTP-01
  443/tcp   api.pool.arcxbt.com HTTPS
  23335/tcp DATUM pool
  23334/tcp hosted Stratum arc-standard
  8333/tcp  Knots P2P (optional but recommended)

Never open:
  8332  Knots RPC
  8080  telemetry API
  7153  public ratum-prime stats
  23336 hosted DATUM
  7155  hosted ratum-prime stats
  23337 knots-filtered Stratum (later phase)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=true; shift ;;
    --env)     ENV_FILE="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *)         echo "Unknown argument: $1" >&2; usage; exit 1 ;;
  esac
done

if [[ ! -f "$ENV_FILE" ]]; then
  echo "[provision-lightsail][ERROR] Missing env file: ${ENV_FILE}" >&2
  echo "Copy ${SCRIPT_DIR}/lightsail.env.example to lightsail.env and fill PAYOUT_ADDRESS, LE_EMAIL." >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

PAYOUT_ADDRESS="${PAYOUT_ADDRESS:-}"
LE_EMAIL="${LE_EMAIL:-}"
API_DOMAIN="${API_DOMAIN:-api.pool.arcxbt.com}"

if [[ -z "$PAYOUT_ADDRESS" || "$PAYOUT_ADDRESS" == REPLACE_WITH_* ]]; then
  echo "[provision-lightsail][ERROR] PAYOUT_ADDRESS is missing or still a placeholder." >&2
  echo "Create a mainnet receiving address you control, put it in ${ENV_FILE}, then rerun." >&2
  echo "Knots IBD can be started later; the pool itself will not start without this address." >&2
  if [[ "$DRY_RUN" == "true" ]]; then
    exit 1
  fi
  exit 1
fi

if [[ -z "$LE_EMAIL" || "$LE_EMAIL" == REPLACE_WITH_* ]]; then
  echo "[provision-lightsail][ERROR] LE_EMAIL is missing or still a placeholder." >&2
  exit 1
fi

export PAYOUT_ADDRESS CHARITY_ADDRESS API_DOMAIN LE_EMAIL DATUM_DOMAIN STRATUM_DOMAIN
export ARC_POOL_CORS_ORIGINS ARC_POOL_INGEST_TOKEN
export LAUNCH_DATE LAUNCH_MONTH_DAYS LAUNCH_DATUM_FEE_BPS LAUNCH_HOSTED_STRATUM_FEE_BPS
export DATUM_FEE_BPS HOSTED_STRATUM_FEE_BPS
export DRY_RUN

args=()
if [[ "$DRY_RUN" == "true" ]]; then
  args+=(--dry-run)
fi

echo "[provision-lightsail] Using env file ${ENV_FILE}"
echo "[provision-lightsail] Lightsail firewall must allow 22, 80, 443, 23335, 23334 (and optionally 8333)."
echo "[provision-lightsail] Keep 8332, 8080, 7153, 23336, 7155, and 23337 closed."

exec bash "${SCRIPT_DIR}/setup-pool.sh" "${args[@]}"
