#!/usr/bin/env bash
# =============================================================================
# Arc Mining Pool — Ubuntu pool host installer
# Installs Bitcoin Knots 29.4.3, builds ratum-prime v0.1.74, telemetry API,
# Caddy TLS, and systemd units. Safe to rerun.
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

DRY_RUN="${DRY_RUN:-false}"
POOL_USER="${POOL_USER:-arcpool}"
DATA_DIR="${DATA_DIR:-/var/lib/arc-pool}"
CONFIG_DIR="${CONFIG_DIR:-/etc/arc-pool}"
KNOTS_VERSION="${KNOTS_VERSION:-29.4.3.knots20260508}"
KNOTS_BASE_URL="${KNOTS_BASE_URL:-https://bitcoinknots.org/files/29.x/${KNOTS_VERSION}}"
KNOTS_SHA256_X86_64="4c67f1139b668fc3b98e339dd16112c636b2c0f42c2294b98fb92d1d27943e24"
KNOTS_SHA256_AARCH64="ec968672b3733751c09f3805987bd1962a4a033737d4d9334328f77298b5d7b0"
KNOTS_SIGNING_FPR="1A3E761F19D2CC7785C5502EA291A2C45D0C504A"
RATUM_VERSION="${RATUM_VERSION:-0.1.74}"
RATUM_COMMIT="${RATUM_COMMIT:-b9ea9f605eba9ba5c7642aff1ceafa5ce4b8f62d}"
RATUM_REPO="${RATUM_REPO:-https://github.com/iohzrd/ratum.git}"
# ratum v0.1.74 is edition 2024, and its locked crates currently need rustc >= 1.90
# (redb 4.3.0). Pin current stable so cargo --locked can compile ratum-prime.
RUST_TOOLCHAIN="${RUST_TOOLCHAIN:-1.101.0}"
DATUM_PORT="${DATUM_PORT:-23335}"
RPC_PORT="${RPC_PORT:-8332}"
API_PORT="${API_PORT:-8080}"
STATS_PORT="${STATS_PORT:-7153}"
HOSTED_DATUM_PORT="${HOSTED_DATUM_PORT:-23336}"
HOSTED_STATS_PORT="${HOSTED_STATS_PORT:-7155}"
STRATUM_PORT="${STRATUM_PORT:-23334}"
STRATUM_FILTERED_PORT="${STRATUM_FILTERED_PORT:-23337}"
SSH_PORT="${SSH_PORT:-22}"
ENABLE_UFW="${ENABLE_UFW:-true}"
ENABLE_P2P="${ENABLE_P2P:-true}"
PAYOUT_ADDRESS="${PAYOUT_ADDRESS:-}"
CHARITY_ADDRESS="${CHARITY_ADDRESS:-}"
API_DOMAIN="${API_DOMAIN:-api.pool.arcxbt.com}"
LE_EMAIL="${LE_EMAIL:-}"
DATUM_DOMAIN="${DATUM_DOMAIN:-datum.arcxbt.com}"
STRATUM_DOMAIN="${STRATUM_DOMAIN:-stratum.arcxbt.com}"
ARC_POOL_CORS_ORIGINS="${ARC_POOL_CORS_ORIGINS:-https://pool.arcxbt.com,https://pool-server.vercel.app}"
ARC_POOL_INGEST_TOKEN="${ARC_POOL_INGEST_TOKEN:-}"
LAUNCH_DATE="${LAUNCH_DATE:-}"
LAUNCH_MONTH_DAYS="${LAUNCH_MONTH_DAYS:-30}"
LAUNCH_DATUM_FEE_BPS="${LAUNCH_DATUM_FEE_BPS:-0}"
LAUNCH_HOSTED_STRATUM_FEE_BPS="${LAUNCH_HOSTED_STRATUM_FEE_BPS:-100}"
DATUM_FEE_BPS="${DATUM_FEE_BPS:-100}"
HOSTED_STRATUM_FEE_BPS="${HOSTED_STRATUM_FEE_BPS:-150}"
SKIP_CADDY="${SKIP_CADDY:-false}"
RATUM_GATEWAY_SHA256_X86_64="e55e92502fba17923023dd9550c8fa601d1680b4fc233035465765587eb71c15"
RATUM_GATEWAY_SHA256_AARCH64="281b3b111ac6958530cad507fb3b6ef6d61621bf68225778a1d6c4d776d45d98"

log()  { printf '[setup-pool] %s\n' "$*"; }
warn() { printf '[setup-pool][WARN] %s\n' "$*" >&2; }
err()  { printf '[setup-pool][ERROR] %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: sudo ./setup-pool.sh [options]

Options:
  --dry-run                Validate and print actions without mutating the host
  --data-dir <path>        Chain, ratum, and SQLite data (default: /var/lib/arc-pool)
  --config-dir <path>      Config directory (default: /etc/arc-pool)
  --datum-port <port>      Public DATUM TCP port (default: 23335)
  --no-ufw                 Skip UFW (Lightsail firewall still required)
  --skip-caddy             Skip Caddy/TLS install
  -h, --help               Show this help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)    DRY_RUN="true"; shift ;;
    --data-dir)   DATA_DIR="$2"; shift 2 ;;
    --config-dir) CONFIG_DIR="$2"; shift 2 ;;
    --datum-port) DATUM_PORT="$2"; shift 2 ;;
    --no-ufw)     ENABLE_UFW="false"; shift ;;
    --skip-caddy) SKIP_CADDY="true"; shift ;;
    -h|--help)    usage; exit 0 ;;
    *)            err "Unknown argument: $1" ;;
  esac
done

run_cmd() {
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] $*"
  else
    "$@"
  fi
}

need_root() {
  if [[ "$DRY_RUN" != "true" && "${EUID}" -ne 0 ]]; then
    err "Please run as root (sudo) or pass --dry-run."
  fi
}

check_os() {
  if [[ ! -f /etc/os-release ]]; then
    err "Cannot detect OS (/etc/os-release missing). Ubuntu 22.04/24.04 LTS required."
  fi
  # shellcheck source=/dev/null
  source /etc/os-release
  log "Detected ${PRETTY_NAME:-unknown}"
}

validate_address() {
  local addr="$1"
  python3 - "$SCRIPT_DIR" "$addr" <<'PY'
import sys
sys.path.insert(0, sys.argv[1])
from xbt_pow import validate_xbt_address
addr = sys.argv[2]
if not validate_xbt_address(addr):
    raise SystemExit(1)
PY
}

payout_ready() {
  [[ -n "$PAYOUT_ADDRESS" && "$PAYOUT_ADDRESS" != REPLACE_WITH_* ]]
}

install_dependencies() {
  log "Installing system packages..."
  local pkgs=(
    ca-certificates curl git jq gnupg openssl tar gzip
    python3 python3-venv python3-pip
    build-essential pkg-config libssl-dev
    ufw debian-keyring debian-archive-keyring apt-transport-https
  )
  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get update -qq
  run_cmd env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${pkgs[@]}"
}

create_service_user() {
  if id -u "$POOL_USER" >/dev/null 2>&1; then
    log "Service user '$POOL_USER' already exists."
  else
    log "Creating unprivileged service user '$POOL_USER'..."
    run_cmd useradd --system --create-home --shell /usr/sbin/nologin "$POOL_USER"
  fi
  run_cmd mkdir -p "$DATA_DIR/knots" "$DATA_DIR/ratum" "$DATA_DIR/ratum-hosted" "$DATA_DIR/gateway-standard" "$DATA_DIR/db" "$CONFIG_DIR" /opt/arc-pool
  run_cmd chown -R "$POOL_USER:$POOL_USER" "$DATA_DIR" /opt/arc-pool
  run_cmd chmod 750 "$DATA_DIR"
  # Configs are root:arcpool 640. The directory must be group-traversable or
  # arcpool services cannot open those files. Safe to rerun.
  run_cmd chown "root:$POOL_USER" "$CONFIG_DIR"
  run_cmd chmod 750 "$CONFIG_DIR"
}

secure_config_file() {
  local path="$1"
  [[ -f "$path" ]] || return 0
  chown "root:$POOL_USER" "$path"
  chmod 640 "$path"
}

verify_knots_release() {
  local tmp="$1"
  local sums="${tmp}/SHA256SUMS"
  local sig="${tmp}/SHA256SUMS.asc"
  local keyfile="${SCRIPT_DIR}/keys/luke-dashjr-codesign.asc"
  curl -fsSL "${KNOTS_BASE_URL}/SHA256SUMS" -o "$sums"
  curl -fsSL "${KNOTS_BASE_URL}/SHA256SUMS.asc" -o "$sig"
  [[ -f "$keyfile" ]] || err "Missing pinned Knots signing key: ${keyfile}"
  gpg --batch --import "$keyfile" >/dev/null 2>&1 || true
  local status
  status="$(gpg --batch --status-fd 1 --verify "$sig" "$sums" 2>/dev/null || true)"
  echo "$status" | grep -q "VALIDSIG ${KNOTS_SIGNING_FPR}" \
    || err "Knots SHA256SUMS.asc is not signed by ${KNOTS_SIGNING_FPR}"
  log "Verified Knots SHA256SUMS signature from ${KNOTS_SIGNING_FPR}"
}

install_knots() {
  if [[ -x /usr/local/bin/bitcoind ]] && /usr/local/bin/bitcoind --version 2>/dev/null | grep -q "${KNOTS_VERSION}"; then
    log "Bitcoin Knots ${KNOTS_VERSION} already installed."
    return 0
  fi
  local arch filename expected
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64)
      filename="bitcoin-${KNOTS_VERSION}-x86_64-linux-gnu.tar.gz"
      expected="$KNOTS_SHA256_X86_64"
      ;;
    aarch64|arm64)
      filename="bitcoin-${KNOTS_VERSION}-aarch64-linux-gnu.tar.gz"
      expected="$KNOTS_SHA256_AARCH64"
      ;;
    *)
      err "Unsupported architecture for official Knots build: ${arch}"
      ;;
  esac

  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would download, GPG-verify, SHA256-verify, and install ${filename}"
    return 0
  fi

  local tmp
  tmp="$(mktemp -d)"
  verify_knots_release "$tmp"
  log "Downloading ${filename}..."
  curl -fsSL "${KNOTS_BASE_URL}/${filename}" -o "${tmp}/${filename}"
  local actual
  actual="$(sha256sum "${tmp}/${filename}" | awk '{print $1}')"
  [[ "$actual" == "$expected" ]] || err "SHA-256 mismatch for ${filename}: ${actual}"
  grep -q "${expected}  ${filename}" "${tmp}/SHA256SUMS" \
    || err "${filename} is not listed with the pinned digest in SHA256SUMS"
  tar -tzf "${tmp}/${filename}" | awk '/^\// || /(^|\/)\.\.(\/|$)/ {bad=1} END{exit bad ? 0 : 1}' \
    && err "Refusing Knots archive with absolute or .. paths"
  tar -xzf "${tmp}/${filename}" -C "$tmp"
  install -m 0755 "${tmp}/bitcoin-${KNOTS_VERSION}/bin/bitcoind" /usr/local/bin/bitcoind
  install -m 0755 "${tmp}/bitcoin-${KNOTS_VERSION}/bin/bitcoin-cli" /usr/local/bin/bitcoin-cli
  rm -rf "$tmp"
  log "Installed Bitcoin Knots ${KNOTS_VERSION}"
}

configure_knots_conf() {
  local conf_path="$DATA_DIR/knots/bitcoin.conf"
  log "Writing pruned Knots config -> ${conf_path}"
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] bitcoin.conf: server=1 prune=20000 dbcache=2048 blockmaxweight=785000 blockreservedweight=66000 rpc cookie, no txindex"
    return 0
  fi
  if [[ -f "$conf_path" ]]; then
    log "Existing ${conf_path} found; leaving it in place."
    return 0
  fi
  cat > "$conf_path" <<EOF
# Bitcoin Knots ${KNOTS_VERSION} — Arc pool node
# Pruned: ratum-prime uses tip RPCs (getblockchaininfo, getblocktemplate,
# submitblock, getblockheader, getblock/getrawtransaction by hash). txindex is unused.
server=1
daemon=0
listen=1
prune=20000
dbcache=2048
maxuploadtarget=2048
blockmaxweight=785000
blockreservedweight=66000

rpcbind=127.0.0.1
rpcallowip=127.0.0.1
rpcport=${RPC_PORT}
EOF
  chmod 600 "$conf_path"
  chown "$POOL_USER:$POOL_USER" "$conf_path"
}

install_rust_and_ratum() {
  if [[ -x /usr/local/bin/ratum-prime ]] && /usr/local/bin/ratum-prime --version 2>/dev/null | grep -q "${RATUM_VERSION}"; then
    log "ratum-prime ${RATUM_VERSION} already installed."
    return 0
  fi
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would install rustup toolchain ${RUST_TOOLCHAIN} and build ratum-prime ${RATUM_VERSION} from ${RATUM_COMMIT}"
    return 0
  fi

  if [[ ! -x /root/.cargo/bin/cargo && ! -x /usr/local/cargo/bin/cargo ]]; then
    log "Installing rustup (needed because ratum v${RATUM_VERSION} releases ship gateway tarballs only)..."
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain "$RUST_TOOLCHAIN"
  fi
  # shellcheck source=/dev/null
  source /root/.cargo/env 2>/dev/null || source /usr/local/cargo/env
  rustup toolchain install "$RUST_TOOLCHAIN"
  rustup default "$RUST_TOOLCHAIN"

  local src="/opt/arc-pool/src/ratum"
  rm -rf "$src"
  mkdir -p /opt/arc-pool/src
  git clone --depth 1 --branch "v${RATUM_VERSION}" "$RATUM_REPO" "$src"
  local head
  head="$(git -C "$src" rev-parse HEAD)"
  [[ "$head" == "$RATUM_COMMIT" ]] || err "ratum v${RATUM_VERSION} resolved to ${head}, expected ${RATUM_COMMIT}"
  log "Building ratum-prime ${RATUM_VERSION} (${RATUM_COMMIT})..."
  cargo build --manifest-path "${src}/Cargo.toml" --release --locked --bin ratum-prime
  install -m 0755 "${src}/target/release/ratum-prime" /usr/local/bin/ratum-prime
  /usr/local/bin/ratum-prime --version
  sha256sum /usr/local/bin/ratum-prime | tee /opt/arc-pool/ratum-prime.sha256
}

install_ratum_gateway() {
  if [[ -x /usr/local/bin/ratum-gateway ]] && /usr/local/bin/ratum-gateway --version 2>/dev/null | grep -q "${RATUM_VERSION}"; then
    log "ratum-gateway ${RATUM_VERSION} already installed."
    return 0
  fi
  local arch filename expected
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64)
      filename="ratum-gateway-${RATUM_VERSION}-x86_64-linux-musl.tar.gz"
      expected="$RATUM_GATEWAY_SHA256_X86_64"
      ;;
    aarch64|arm64)
      filename="ratum-gateway-${RATUM_VERSION}-aarch64-linux-musl.tar.gz"
      expected="$RATUM_GATEWAY_SHA256_AARCH64"
      ;;
    *)
      err "Unsupported architecture for ratum-gateway: ${arch}"
      ;;
  esac
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would download, SHA256-verify, and install ${filename}"
    return 0
  fi
  local tmp
  tmp="$(mktemp -d)"
  curl -fsSL "https://github.com/iohzrd/ratum/releases/download/v${RATUM_VERSION}/${filename}" -o "${tmp}/${filename}"
  local actual
  actual="$(sha256sum "${tmp}/${filename}" | awk '{print $1}')"
  [[ "$actual" == "$expected" ]] || err "SHA-256 mismatch for ${filename}: ${actual}"
  tar -tzf "${tmp}/${filename}" | awk '/^\// || /(^|\/)\.\.(\/|$)/ {bad=1} END{exit bad ? 0 : 1}' \
    && err "Refusing gateway archive with absolute or .. paths"
  tar -xzf "${tmp}/${filename}" -C "$tmp"
  local found
  found="$(find "$tmp" -type f -name ratum-gateway | head -n 1)"
  [[ -n "$found" ]] || err "ratum-gateway binary missing from ${filename}"
  install -m 0755 "$found" /usr/local/bin/ratum-gateway
  rm -rf "$tmp"
  log "Installed ratum-gateway ${RATUM_VERSION}"
}

install_db_logger() {
  log "Installing telemetry API (db_logger.py + ratum_adapter.py)..."
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would copy telemetry modules, fee_policy.py, and helper scripts into /opt/arc-pool"
    return 0
  fi
  cp -f "$SCRIPT_DIR/db_logger.py" "$SCRIPT_DIR/xbt_pow.py" "$SCRIPT_DIR/ratum_adapter.py" \
    "$SCRIPT_DIR/fee_policy.py" "$SCRIPT_DIR/write-fee-schedule.py" "$SCRIPT_DIR/requirements.txt" /opt/arc-pool/
  install -m 0755 "$SCRIPT_DIR/wait-for-knots-rpc.sh" /opt/arc-pool/wait-for-knots-rpc.sh
  install -m 0755 "$SCRIPT_DIR/wait-for-hosted-prime.sh" /opt/arc-pool/wait-for-hosted-prime.sh
  install -m 0755 "$SCRIPT_DIR/print-pool-pubkey.sh" /opt/arc-pool/print-pool-pubkey.sh
  install -m 0755 "$SCRIPT_DIR/health-check.sh" /opt/arc-pool/health-check.sh
  install -m 0755 "$SCRIPT_DIR/refresh-fees.sh" /opt/arc-pool/refresh-fees.sh
  python3 -m venv /opt/arc-pool/venv
  /opt/arc-pool/venv/bin/pip install --quiet --upgrade pip
  /opt/arc-pool/venv/bin/pip install --quiet -r /opt/arc-pool/requirements.txt
  chown -R "$POOL_USER:$POOL_USER" /opt/arc-pool
}

write_runtime_configs() {
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would write fee-schedule.json, both ratum configs, gateway-arc-standard.json, and env files"
    return 0
  fi

  export LAUNCH_DATE LAUNCH_MONTH_DAYS LAUNCH_DATUM_FEE_BPS LAUNCH_HOSTED_STRATUM_FEE_BPS
  export DATUM_FEE_BPS HOSTED_STRATUM_FEE_BPS
  export ARC_FEE_SCHEDULE_PATH="$CONFIG_DIR/fee-schedule.json"
  /opt/arc-pool/venv/bin/python /opt/arc-pool/write-fee-schedule.py
  secure_config_file "$CONFIG_DIR/fee-schedule.json"
  local datum_bps hosted_bps
  datum_bps="$(/opt/arc-pool/venv/bin/python /opt/arc-pool/fee_policy.py datum-bps)"
  hosted_bps="$(/opt/arc-pool/venv/bin/python /opt/arc-pool/fee_policy.py hosted-bps)"

  if [[ -z "$ARC_POOL_INGEST_TOKEN" ]]; then
    if [[ -f "$CONFIG_DIR/db-logger.env" ]] && grep -q '^ARC_POOL_INGEST_TOKEN=.\+' "$CONFIG_DIR/db-logger.env"; then
      ARC_POOL_INGEST_TOKEN="$(grep '^ARC_POOL_INGEST_TOKEN=' "$CONFIG_DIR/db-logger.env" | cut -d= -f2-)"
    else
      ARC_POOL_INGEST_TOKEN="$(openssl rand -hex 24)"
    fi
  fi

  cat > "$CONFIG_DIR/db-logger.env" <<EOF
ARC_POOL_API_HOST=127.0.0.1
ARC_POOL_API_PORT=${API_PORT}
ARC_POOL_DB_PATH=${DATA_DIR}/db/pool_metrics.db
ARC_POOL_INGEST_TOKEN=${ARC_POOL_INGEST_TOKEN}
ARC_POOL_CORS_ORIGINS=${ARC_POOL_CORS_ORIGINS}
ARC_POOL_DATUM_HOST=${DATUM_DOMAIN}
ARC_POOL_DATUM_PORT=${DATUM_PORT}
ARC_POOL_STRATUM_HOST=${STRATUM_DOMAIN}
ARC_POOL_STRATUM_PORT=${STRATUM_PORT}
ARC_POOL_STRATUM_FILTERED_PORT=${STRATUM_FILTERED_PORT}
ARC_FEE_SCHEDULE_PATH=${CONFIG_DIR}/fee-schedule.json
LAUNCH_DATE=${LAUNCH_DATE}
LAUNCH_MONTH_DAYS=${LAUNCH_MONTH_DAYS}
DATUM_FEE_BPS=${DATUM_FEE_BPS}
HOSTED_STRATUM_FEE_BPS=${HOSTED_STRATUM_FEE_BPS}
ARC_POOL_CHARITY_PERCENT=0
RATUM_PRIME_STATS_URL=http://127.0.0.1:${STATS_PORT}
RATUM_PRIME_HOSTED_STATS_URL=http://127.0.0.1:${HOSTED_STATS_PORT}
EOF
  secure_config_file "$CONFIG_DIR/db-logger.env"

  cat > "$CONFIG_DIR/ratum.toml" <<EOF
listen = "0.0.0.0:${DATUM_PORT}"
stats-listen = "127.0.0.1:${STATS_PORT}"
data-dir = "${DATA_DIR}/ratum"
rpc = "http://127.0.0.1:${RPC_PORT}"
rpc-cookie = "${DATA_DIR}/knots/.cookie"
payout-address = "${PAYOUT_ADDRESS}"
fee-bps = ${datum_bps}
require-v3 = true
max-connections = 1024
max-connections-per-ip = 32
coinbase-tag = "/ArcXBT-DATUM/"
motd = "Arc Mining Pool (XBT Blake2b-256 DATUM)"
EOF
  secure_config_file "$CONFIG_DIR/ratum.toml"

  cat > "$CONFIG_DIR/ratum-hosted.toml" <<EOF
listen = "127.0.0.1:${HOSTED_DATUM_PORT}"
stats-listen = "127.0.0.1:${HOSTED_STATS_PORT}"
data-dir = "${DATA_DIR}/ratum-hosted"
rpc = "http://127.0.0.1:${RPC_PORT}"
rpc-cookie = "${DATA_DIR}/knots/.cookie"
payout-address = "${PAYOUT_ADDRESS}"
fee-bps = ${hosted_bps}
require-v3 = true
max-connections = 256
max-connections-per-ip = 32
coinbase-tag = "/ArcXBT-HOSTED/"
motd = "Arc Mining Pool hosted Stratum (Arc-built template)"
EOF
  secure_config_file "$CONFIG_DIR/ratum-hosted.toml"

  cat > "$CONFIG_DIR/ratum-prime.env" <<EOF
RUST_LOG=info
EOF
  secure_config_file "$CONFIG_DIR/ratum-prime.env"

  cat > "$CONFIG_DIR/caddy.env" <<EOF
API_DOMAIN=${API_DOMAIN}
LE_EMAIL=${LE_EMAIL}
EOF
  chmod 640 "$CONFIG_DIR/caddy.env"

  if [[ -n "$CHARITY_ADDRESS" && "$CHARITY_ADDRESS" != REPLACE_WITH_* ]]; then
    printf '%s\n' "$CHARITY_ADDRESS" > "$CONFIG_DIR/charity.address"
    chmod 644 "$CONFIG_DIR/charity.address"
  fi
}

install_caddy() {
  if [[ "$SKIP_CADDY" == "true" ]]; then
    log "Skipping Caddy (--skip-caddy)."
    return 0
  fi
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would install Caddy and proxy ${API_DOMAIN} -> 127.0.0.1:${API_PORT}"
    return 0
  fi
  if ! command -v caddy >/dev/null 2>&1; then
    log "Installing Caddy from the official apt repository..."
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
    apt-get update -qq
    DEBIAN_FRONTEND=noninteractive apt-get install -y caddy
  fi
  install -m 0644 "$SCRIPT_DIR/Caddyfile" /etc/caddy/Caddyfile
  mkdir -p /etc/systemd/system/caddy.service.d
  cat > /etc/systemd/system/caddy.service.d/arc-pool.conf <<EOF
[Service]
EnvironmentFile=${CONFIG_DIR}/caddy.env
EOF
  systemctl daemon-reload
  systemctl enable caddy
  if [[ -n "$LE_EMAIL" && "$LE_EMAIL" != REPLACE_WITH_* ]]; then
    systemctl restart caddy || warn "Caddy restart failed; Let's Encrypt needs ${API_DOMAIN} to point at this host."
  else
    warn "LE_EMAIL unset; Caddy installed but not restarted for TLS."
  fi
}

configure_ufw() {
  if [[ "$ENABLE_UFW" != "true" ]]; then
    log "Skipping UFW (--no-ufw)."
    return 0
  fi
  log "Configuring UFW (SSH, HTTP/HTTPS, DATUM; optional P2P). RPC/API/stats stay closed."
  run_cmd ufw default deny incoming
  run_cmd ufw default allow outgoing
  run_cmd ufw allow "${SSH_PORT}/tcp" comment "SSH"
  run_cmd ufw allow 80/tcp comment "ACME HTTP-01"
  run_cmd ufw allow 443/tcp comment "Telemetry API HTTPS"
  run_cmd ufw allow "${DATUM_PORT}/tcp" comment "DATUM pool"
  run_cmd ufw allow "${STRATUM_PORT}/tcp" comment "Hosted Stratum arc-standard"
  if [[ "$ENABLE_P2P" == "true" ]]; then
    run_cmd ufw allow 8333/tcp comment "Knots P2P"
  fi
  run_cmd ufw deny "${RPC_PORT}/tcp" comment "Block Knots RPC"
  run_cmd ufw deny "${API_PORT}/tcp" comment "Block raw telemetry API"
  run_cmd ufw deny "${STATS_PORT}/tcp" comment "Block ratum-prime stats"
  run_cmd ufw deny "${HOSTED_DATUM_PORT}/tcp" comment "Block hosted DATUM"
  run_cmd ufw deny "${HOSTED_STATS_PORT}/tcp" comment "Block hosted stats"
  run_cmd ufw deny "${STRATUM_FILTERED_PORT}/tcp" comment "knots-filtered reserved"
  run_cmd ufw --force enable
}

install_systemd_units() {
  log "Installing systemd units..."
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would install Knots, dual ratum-prime, hosted gateway, fee-refresh timer, and API units"
    return 0
  fi
  install -m 0644 "$SCRIPT_DIR/systemd/arc-knots.service" /etc/systemd/system/arc-knots.service
  install -m 0644 "$SCRIPT_DIR/systemd/arc-ratum-prime.service" /etc/systemd/system/arc-ratum-prime.service
  install -m 0644 "$SCRIPT_DIR/systemd/arc-ratum-prime-hosted.service" /etc/systemd/system/arc-ratum-prime-hosted.service
  install -m 0644 "$SCRIPT_DIR/systemd/arc-gateway-standard.service" /etc/systemd/system/arc-gateway-standard.service
  install -m 0644 "$SCRIPT_DIR/systemd/arc-db-logger.service" /etc/systemd/system/arc-db-logger.service
  install -m 0644 "$SCRIPT_DIR/systemd/arc-fee-refresh.service" /etc/systemd/system/arc-fee-refresh.service
  install -m 0644 "$SCRIPT_DIR/systemd/arc-fee-refresh.timer" /etc/systemd/system/arc-fee-refresh.timer
  systemctl daemon-reload
  systemctl enable arc-knots.service arc-db-logger.service arc-fee-refresh.timer
  systemctl start arc-fee-refresh.timer
  systemctl restart arc-db-logger.service
  systemctl restart arc-knots.service
}

start_pool_if_ready() {
  if [[ "$DRY_RUN" == "true" ]]; then
    if payout_ready; then
      log "[DRY-RUN] PAYOUT_ADDRESS present; would start ratum-prime after Knots RPC is up"
    else
      warn "[DRY-RUN] PAYOUT_ADDRESS missing; Knots IBD would start, ratum-prime would stay stopped"
    fi
    return 0
  fi

  if ! payout_ready; then
    warn "PAYOUT_ADDRESS is missing or still a placeholder. Knots IBD is running; ratum-prime will not start."
    systemctl disable --now arc-ratum-prime.service >/dev/null 2>&1 || true
    return 0
  fi
  if ! validate_address "$PAYOUT_ADDRESS"; then
    err "PAYOUT_ADDRESS is not a valid mainnet address: ${PAYOUT_ADDRESS}"
  fi
  if [[ -n "$CHARITY_ADDRESS" && "$CHARITY_ADDRESS" != REPLACE_WITH_* ]]; then
    validate_address "$CHARITY_ADDRESS" || err "CHARITY_ADDRESS is not a valid mainnet address"
  fi
  systemctl enable arc-ratum-prime.service arc-ratum-prime-hosted.service
  if /opt/arc-pool/wait-for-knots-rpc.sh; then
    /opt/arc-pool/refresh-fees.sh || true
    systemctl restart arc-ratum-prime.service
    systemctl restart arc-ratum-prime-hosted.service
    sleep 2
    if [[ -f "${DATA_DIR}/ratum/ratum-prime.key" ]]; then
      log "Public DATUM pool pubkey (copy into the installer after review):"
      /opt/arc-pool/print-pool-pubkey.sh || true
      warn "Back up ${DATA_DIR}/ratum/ratum-prime.key offline. Losing it changes the pinned pubkey."
    fi
    write_hosted_gateway_config
    if [[ -f "$CONFIG_DIR/gateway-arc-standard.json" ]]; then
      systemctl enable arc-gateway-standard.service
      systemctl restart arc-gateway-standard.service || warn "Hosted gateway did not start yet; Knots may still be in IBD."
    fi
  else
    warn "Knots RPC not ready yet; enable pool units and start them after IBD/RPC is up."
  fi
}

write_hosted_gateway_config() {
  local pubkey=""
  if [[ -f "${DATA_DIR}/ratum-hosted/ratum-prime.key" ]]; then
    pubkey="$(RATUM_PRIME_STATS_URL="http://127.0.0.1:${HOSTED_STATS_PORT}/stats.json" /opt/arc-pool/print-pool-pubkey.sh "${DATA_DIR}/ratum-hosted/ratum-prime.key" | head -n 1)"
  fi
  if [[ ! "$pubkey" =~ ^[0-9a-fA-F]{128}$ ]]; then
    warn "Hosted pool pubkey not ready; gateway config not written yet."
    return 0
  fi
  cat > "$CONFIG_DIR/gateway-arc-standard.json" <<EOF
{
  "bitcoind": {
    "rpcurl": "http://127.0.0.1:${RPC_PORT}",
    "rpccookiefile": "${DATA_DIR}/knots/.cookie",
    "work_update_seconds": 40,
    "notify_fallback": true
  },
  "stratum": {
    "listen_addr": "0.0.0.0",
    "listen_port": ${STRATUM_PORT},
    "max_clients": 256,
    "max_clients_per_thread": 64,
    "max_threads": 4,
    "vardiff_min": 16384,
    "require_address_username": true
  },
  "mining": {
    "pool_address": "${PAYOUT_ADDRESS}",
    "coinbase_tag_secondary": "Arc-built template"
  },
  "datum": {
    "pool_host": "127.0.0.1",
    "pool_port": ${HOSTED_DATUM_PORT},
    "pool_pubkey": "${pubkey}",
    "pooled_mining_only": true,
    "protocol_v3": true
  },
  "api": {
    "listen_addr": "127.0.0.1",
    "listen_port": 7152,
    "miner_listen_addr": "127.0.0.1",
    "miner_listen_port": 8000,
    "modify_conf": false
  }
}
EOF
  secure_config_file "$CONFIG_DIR/gateway-arc-standard.json"
  log "Wrote arc-standard hosted gateway config (knots-filtered stays later-phase)."
}

main() {
  need_root
  check_os
  install_dependencies
  create_service_user
  install_knots
  configure_knots_conf
  install_rust_and_ratum
  install_ratum_gateway
  install_db_logger
  write_runtime_configs
  configure_ufw
  install_systemd_units
  install_caddy
  start_pool_if_ready
  log "Pool server provisioning complete."
  log "  DATUM TCP ingress : 0.0.0.0:${DATUM_PORT}"
  log "  Hosted Stratum    : 0.0.0.0:${STRATUM_PORT} (arc-standard, Arc-built template)"
  log "  knots-filtered    : reserved :${STRATUM_FILTERED_PORT}, needs a second Knots node"
  log "  Knots JSON-RPC    : 127.0.0.1:${RPC_PORT} (loopback only)"
  log "  Telemetry REST API: http://127.0.0.1:${API_PORT}/api/stats"
  log "  ratum-prime stats : 127.0.0.1:${STATS_PORT} (loopback only)"
  log "  Public API        : https://${API_DOMAIN}"
}

main
