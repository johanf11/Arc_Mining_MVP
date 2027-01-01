#!/usr/bin/env bash
# =============================================================================
# Arc Mining Pool — Client Onboarding Script (macOS & Linux, Local & VPS Modes)
# =============================================================================
# Configures a sovereign XBT (Blake2b-256) Knots 29.4.3+ node and
# Blake2b-256 DATUM gateway (ratum-gateway) without ever touching
# private keys or wallet seeds (public mainnet payout address only).
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="local"
PAYOUT_ADDRESS=""
WORKER_NAME="$(hostname -s 2>/dev/null || echo 'arc-laptop')"
POOL_HOST="${ARC_POOL_DATUM_HOST:-pool.arcxbt.example}"
POOL_PORT="${ARC_POOL_DATUM_PORT:-23335}"
DATUM_LOCAL_BIND="127.0.0.1:23334"
RPC_HOST="127.0.0.1"
RPC_PORT="8332"
DASHBOARD_URL="${ARC_POOL_DASHBOARD_URL:-https://pool-server.vercel.app}"
CONFIG_DIR="${ARC_CLIENT_CONFIG_DIR:-$HOME/.arc-mining}"
KNOTS_DATA_DIR="${ARC_KNOTS_DATA_DIR:-$HOME/.arc-mining/knots}"
PRUNE_MB="550"
DRY_RUN="false"
NO_LAUNCH="false"
ALLOW_LEGACY_XBT_PREFIX="${ALLOW_LEGACY_XBT_PREFIX:-false}"

log()  { printf '[arc-onboard] %s\n' "$*"; }
warn() { printf '[arc-onboard][WARN] %s\n' "$*" >&2; }
err()  { printf '[arc-onboard][ERROR] %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: ./connect-to-pool.sh --address <bc1q...|bc1p...|1...|3...> [options]

Options:
  --mode <local|vps>       Deployment profile: 'local' laptop/desktop (default) or 'vps' single-tenant cloud node
  --address <address>      Public mainnet payout address (bc1q..., bc1p..., 1..., or 3...)
  --worker <name>          Worker identifier (default: current hostname)
  --pool-host <host>       Upstream Arc Pool DATUM host (default: pool.arcxbt.example)
  --pool-port <port>       Upstream Arc Pool DATUM TCP port (default: 23335)
  --dashboard-url <url>    Pool web dashboard URL for share verification
  --config-dir <path>      Directory to store generated gateway.toml & xbt-knots.conf (default: ~/.arc-mining)
  --prune-mb <mb>          Pruned node disk cap in MB for local mode (default: 550)
  --no-launch              Write configuration files without launching the DATUM gateway daemon
  --dry-run                Validate inputs & print planned actions without modifying files/services
  -h, --help               Show this help message

Environment:
  ALLOW_LEGACY_XBT_PREFIX=true  Test/migration only: also accept legacy xbt1... mock addresses
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)          MODE="$2"; shift 2 ;;
    --address)       PAYOUT_ADDRESS="$2"; shift 2 ;;
    --worker)        WORKER_NAME="$2"; shift 2 ;;
    --pool-host)     POOL_HOST="$2"; shift 2 ;;
    --pool-port)     POOL_PORT="$2"; shift 2 ;;
    --dashboard-url) DASHBOARD_URL="$2"; shift 2 ;;
    --config-dir)    CONFIG_DIR="$2"; KNOTS_DATA_DIR="$2/knots"; shift 2 ;;
    --prune-mb)      PRUNE_MB="$2"; shift 2 ;;
    --no-launch)     NO_LAUNCH="true"; shift ;;
    --dry-run)       DRY_RUN="true"; shift ;;
    -h|--help)       usage; exit 0 ;;
    *)               err "Unknown argument: $1" ;;
  esac
done

detect_platform() {
  OS_NAME="$(uname -s)"
  ARCH_NAME="$(uname -m)"
  case "$OS_NAME" in
    Darwin)
      PLATFORM="macos"
      case "$ARCH_NAME" in
        arm64)  ARCH_LABEL="apple-silicon-arm64" ;;
        x86_64) ARCH_LABEL="intel-x86_64" ;;
        *)      err "Unsupported macOS architecture: $ARCH_NAME" ;;
      esac
      ;;
    Linux)
      PLATFORM="linux"
      DISTRO="unknown"
      if [[ -f /etc/os-release ]]; then
        # shellcheck source=/dev/null
        source /etc/os-release
        DISTRO="${ID:-unknown}"
      fi
      case "$ARCH_NAME" in
        x86_64|amd64)  ARCH_LABEL="linux-x86_64 (${DISTRO})" ;;
        aarch64|arm64) ARCH_LABEL="linux-arm64 (${DISTRO})" ;;
        *)             err "Unsupported Linux architecture: $ARCH_NAME" ;;
      esac
      ;;
    *)
      err "Unsupported operating system: $OS_NAME (macOS and Linux supported)"
      ;;
  esac
  log "Detected platform: ${PLATFORM} / ${ARCH_LABEL}"
}

validate_payout_address() {
  if ! command -v python3 >/dev/null 2>&1; then
    err "python3 is required to validate the payout address."
  fi

  PYTHONPATH="${SCRIPT_DIR}/../pool-server${PYTHONPATH:+:${PYTHONPATH}}" \
    python3 - "$PAYOUT_ADDRESS" "$ALLOW_LEGACY_XBT_PREFIX" <<'PY'
import sys

from xbt_pow import validate_xbt_address

address, allow_legacy = sys.argv[1], sys.argv[2].strip().lower() == "true"
raise SystemExit(0 if validate_xbt_address(address, allow_legacy_xbt=allow_legacy) else 1)
PY
}

validate_inputs() {
  if [[ "$MODE" != "local" && "$MODE" != "vps" ]]; then
    err "Invalid --mode '$MODE'. Supported values: local, vps."
  fi

  if [[ -z "$PAYOUT_ADDRESS" ]]; then
    if [[ -t 0 ]]; then
      printf 'Enter your public mainnet payout address (bc1q..., bc1p..., 1..., or 3...): '
      read -r PAYOUT_ADDRESS
    else
      err "Missing required --address <bc1q...|bc1p...|1...|3...> flag (non-interactive shell)."
    fi
  fi

  if ! validate_payout_address; then
    err "Invalid public payout address. Use bc1q..., bc1p..., 1..., or 3...; legacy xbt1... requires ALLOW_LEGACY_XBT_PREFIX=true. Never supply private keys or seed phrases."
  fi

  if ! [[ "$POOL_PORT" =~ ^[0-9]+$ ]] || (( POOL_PORT < 1 || POOL_PORT > 65535 )); then
    err "Invalid --pool-port: $POOL_PORT"
  fi

  if [[ "$MODE" == "vps" ]]; then
    DATUM_LOCAL_BIND="0.0.0.0:23334"
  fi
  log "Validated public payout address: ${PAYOUT_ADDRESS} (mode=${MODE}, zero-key guarantee enforced)"
}

check_knots_node() {
  log "Checking local XBT Knots 29.4.3+ (Blake2b-256) installation..."
  if command -v xbt-knotsd >/dev/null 2>&1; then
    local ver
    ver="$(xbt-knotsd --version | head -n 1)"
    log "Found xbt-knotsd: ${ver}"
  else
    warn "xbt-knotsd (XBT Knots 29.4.3+ Blake2b-256) was not found in PATH."
    warn "Install the BLAKE2b-256 checksum-verified XBT Knots 29.4.3+ release for ${ARCH_LABEL} or run client-onboarding/docker-compose.local.yml."
  fi
}

check_ratum_gateway() {
  log "Checking Blake2b-256 DATUM gateway (ratum-gateway)..."
  if command -v ratum-gateway >/dev/null 2>&1; then
    log "Found ratum-gateway: $(command -v ratum-gateway)"
  elif command -v cargo >/dev/null 2>&1; then
    warn "ratum-gateway not installed yet. Rust toolchain detected ($(rustc --version)); you can build ratum-gateway from verified source via cargo."
  else
    warn "ratum-gateway not found and Rust (cargo) is not installed. Install Rust (https://rustup.rs) or a verified ratum-gateway release binary."
  fi
}

write_configurations() {
  local knots_conf="${KNOTS_DATA_DIR}/xbt-knots.conf"
  local gateway_toml="${CONFIG_DIR}/gateway.toml"

  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would create ${KNOTS_DATA_DIR} and write:"
    log "[DRY-RUN]   ${knots_conf} (mode=${MODE}, prune=${PRUNE_MB}MB in local mode, blockmaxweight=785000, rpcbind=127.0.0.1:${RPC_PORT})"
    log "[DRY-RUN]   ${gateway_toml} (pool=${POOL_HOST}:${POOL_PORT}, datum_listener=${DATUM_LOCAL_BIND}, coinbase=${PAYOUT_ADDRESS})"
    return 0
  fi

  mkdir -p "$KNOTS_DATA_DIR" "$CONFIG_DIR"
  chmod 700 "$CONFIG_DIR"

  if [[ "$MODE" == "local" ]]; then
    cat > "$knots_conf" <<EOF
# XBT (Blake2b-256) Knots 29.4.3+ — Sovereign Local Node Profile
# Lightweight background execution with pruning & strict loopback RPC isolation.
# Coinbase maturity period: 25,920 blocks (~180 days) active from block 979,919.

server=1
prune=${PRUNE_MB}
dbcache=256
maxmempool=150
par=2
blockmaxweight=785000

# Loopback-only JSON-RPC using random cookie authentication (.cookie)
rpcbind=${RPC_HOST}
rpcallowip=127.0.0.1
rpcport=${RPC_PORT}
EOF
  else
    cat > "$knots_conf" <<EOF
# XBT (Blake2b-256) Knots 29.4.3+ — Single-Tenant Dedicated Cloud Node Profile
# Optimized for dedicated single-tenant instances (AWS EC2, DigitalOcean, Hetzner, Vultr).

server=1
txindex=1
dbcache=1024
blockmaxweight=785000

# Loopback-only JSON-RPC using random cookie authentication (.cookie)
rpcbind=${RPC_HOST}
rpcallowip=127.0.0.1
rpcport=${RPC_PORT}
EOF
  fi
  chmod 600 "$knots_conf"

  cat > "$gateway_toml" <<EOF
# Arc Mining Pool — Blake2b-256 DATUM Client Gateway (ratum-gateway)
# Generated by connect-to-pool.sh (mode=${MODE})

[network]
chain = "xbt-mainnet"
pow_algorithm = "blake2b-256"
template_protocol = "datum"
coinbase_maturity_blocks = 25920

[node_rpc]
host = "${RPC_HOST}"
port = ${RPC_PORT}
cookie_file = "${KNOTS_DATA_DIR}/.cookie"

[pool]
host = "${POOL_HOST}"
port = ${POOL_PORT}
tls = true

[miner]
coinbase_address = "${PAYOUT_ADDRESS}"
worker_name = "${WORKER_NAME}"

[datum_listener]
bind_addr = "${DATUM_LOCAL_BIND}"
initial_difficulty = 8192
EOF
  chmod 600 "$gateway_toml"

  log "Wrote Knots config  : ${knots_conf}"
  log "Wrote Gateway config: ${gateway_toml}"
}

configure_vps_extras() {
  if [[ "$MODE" != "vps" ]]; then
    return 0
  fi
  log "Single-Tenant Cloud Node mode selected — generating systemd service template and firewall instructions..."
  local unit_file="${CONFIG_DIR}/arc-ratum-gateway.service"
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would write systemd unit template ${unit_file} and recommend UFW allow 23334/tcp (DATUM gateway) while keeping 8332/tcp loopback-only."
    return 0
  fi

  cat > "$unit_file" <<EOF
[Unit]
Description=Arc Mining Pool Local Blake2b-256 DATUM Gateway (ratum-gateway)
After=network-online.target

[Service]
Type=simple
ExecStart=/usr/local/bin/ratum-gateway --config ${CONFIG_DIR}/gateway.toml
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  log "Generated systemd unit template: ${unit_file}"
  log "Recommended Single-Tenant VPS UFW rules:"
  log "  sudo ufw allow 22/tcp && sudo ufw allow 23334/tcp && sudo ufw deny 8332/tcp && sudo ufw enable"
}

launch_and_display_instructions() {
  if [[ "$DRY_RUN" != "true" && "$NO_LAUNCH" != "true" ]] && command -v ratum-gateway >/dev/null 2>&1; then
    log "Starting ratum-gateway with ${CONFIG_DIR}/gateway.toml..."
    ratum-gateway --config "${CONFIG_DIR}/gateway.toml" &
    local gw_pid=$!
    log "ratum-gateway launched (PID ${gw_pid})."
  elif [[ "$NO_LAUNCH" == "true" ]]; then
    log "Skipping gateway launch (--no-launch)."
  else
    log "Gateway config ready. Once ratum-gateway is installed, run:"
    log "  ratum-gateway --config \"${CONFIG_DIR}/gateway.toml\""
  fi

  cat <<EOF

================================================================================
  ArcXBT · Arc Mining Pool (XBT Blake2b-256 DATUM) — Onboarding Ready
================================================================================
  Mode                   : ${MODE}
  Payout Address         : ${PAYOUT_ADDRESS} (public Bech32 only — no private keys)
  Worker Name            : ${WORKER_NAME}
  Local DATUM Gateway    : datum+tcp://${DATUM_LOCAL_BIND}
  Upstream DATUM Pool    : datum+tcp://${POOL_HOST}:${POOL_PORT}
  Knots RPC (Isolated)   : http://${RPC_HOST}:${RPC_PORT} (loopback only)

  Point your Blake2b-256 ASICs or hash routing endpoint to:
    DATUM URL   : datum+tcp://${DATUM_LOCAL_BIND}
    Username    : ${PAYOUT_ADDRESS}.${WORKER_NAME}
    Password    : x
    (For remote hash routing in local mode, expose port 23334 via an
     authenticated TCP tunnel or run --mode vps on a single-tenant cloud node.)

  Verify accepted shares & ~180-day (25,920-block) Coinbase Maturity Period:
    ${DASHBOARD_URL}/?miner=${PAYOUT_ADDRESS}
================================================================================
EOF
}

main() {
  detect_platform
  validate_inputs
  check_knots_node
  check_ratum_gateway
  write_configurations
  configure_vps_extras
  launch_and_display_instructions
}

main
