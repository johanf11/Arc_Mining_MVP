#!/usr/bin/env bash
# =============================================================================
# Arc Mining Pool — Ubuntu 22.04/24.04 LTS Pool Server Provisioning Script
# =============================================================================
# Provisions a sovereign XBT (Blake2b-256) DATUM mining pool backend:
#   - Installs system build & runtime dependencies
#   - Fetches/installs XBT Knots 29.4.3+ (Blake2b-256) enforcing
#     blockmaxweight=785000 and the 25,920-block (~180-day) maturity period
#   - Generates loopback-only knots.conf with random RPC credentials
#   - Configures UFW firewall (allows ONLY DATUM TCP 23335 & SSH 22; blocks RPC 8332)
#   - Provisions systemd services: xbt-knots.service, xbt-pool.service, xbt-db-logger.service
#
# Designed for bare-metal Ubuntu, Hetzner/DO/Vultr VPS, or AWS EC2 user-data.
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Configurable defaults (override via env or CLI flags)
DRY_RUN="${DRY_RUN:-false}"
POOL_USER="${POOL_USER:-arcpool}"
DATA_DIR="${DATA_DIR:-/var/lib/arc-pool}"
CONFIG_DIR="${CONFIG_DIR:-/etc/arc-pool}"
KNOTS_VERSION="${KNOTS_VERSION:-29.4.3}"
KNOTS_DOWNLOAD_URL="${KNOTS_DOWNLOAD_URL:-}"
KNOTS_BLAKE2B="${KNOTS_BLAKE2B:-}"
DATUM_PORT="${DATUM_PORT:-23335}"
RPC_PORT="${RPC_PORT:-8332}"
API_PORT="${API_PORT:-8080}"
SSH_PORT="${SSH_PORT:-22}"
ENABLE_UFW="${ENABLE_UFW:-true}"

log()  { printf '[setup-pool] %s\n' "$*"; }
warn() { printf '[setup-pool][WARN] %s\n' "$*" >&2; }
err()  { printf '[setup-pool][ERROR] %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: sudo ./setup-pool.sh [options]

Options:
  --dry-run                Validate environment and render configs without mutating the host
  --data-dir <path>        Pool & XBT chain data directory (default: /var/lib/arc-pool)
  --config-dir <path>      Pool configuration directory (default: /etc/arc-pool)
  --datum-port <port>      Public DATUM TCP port (default: 23335)
  --knots-url <url>        Optional verified release tarball URL for XBT Knots 29.4.3+ Blake2b-256
  --knots-blake2b <hash>   Expected 64-hex BLAKE2b-256 checksum for --knots-url
  --no-ufw                 Skip UFW configuration (e.g., when AWS Security Groups manage ingress)
  -h, --help               Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)       DRY_RUN="true"; shift ;;
    --data-dir)      DATA_DIR="$2"; shift 2 ;;
    --config-dir)    CONFIG_DIR="$2"; shift 2 ;;
    --datum-port)    DATUM_PORT="$2"; shift 2 ;;
    --knots-url)     KNOTS_DOWNLOAD_URL="$2"; shift 2 ;;
    --knots-blake2b) KNOTS_BLAKE2B="$2"; shift 2 ;;
    --no-ufw)        ENABLE_UFW="false"; shift ;;
    -h|--help)       usage; exit 0 ;;
    *)               err "Unknown argument: $1" ;;
  esac
done

run_cmd() {
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] $*"
  else
    "$@"
  fi
}

check_os() {
  if [[ ! -f /etc/os-release ]]; then
    err "Cannot detect OS (/etc/os-release missing). Ubuntu 22.04/24.04 LTS required."
  fi
  # shellcheck source=/dev/null
  source /etc/os-release
  if [[ "${ID:-}" != "ubuntu" && "${ID_LIKE:-}" != *"ubuntu"* ]]; then
    warn "Detected ${PRETTY_NAME:-unknown}; this script targets Ubuntu 22.04/24.04 LTS."
  else
    log "Detected ${PRETTY_NAME}"
  fi
  if [[ "$DRY_RUN" != "true" && "${EUID}" -ne 0 ]]; then
    err "Please run as root (e.g. sudo ./setup-pool.sh) or pass --dry-run."
  fi
}

install_dependencies() {
  log "Installing required system dependencies..."
  local pkgs=(
    build-essential
    cmake
    libboost-all-dev
    libevent-dev
    libssl-dev
    sqlite3
    libsqlite3-dev
    ufw
    curl
    git
    jq
    python3
    python3-venv
    python3-pip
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
  run_cmd mkdir -p "$DATA_DIR/knots" "$DATA_DIR/db" "$CONFIG_DIR" /opt/arc-pool
  run_cmd chown -R "$POOL_USER:$POOL_USER" "$DATA_DIR" "$CONFIG_DIR" /opt/arc-pool
}

verify_blake2b_256() {
  local file_path="$1"
  local expected="$2"
  local actual
  if command -v b2sum >/dev/null 2>&1; then
    actual="$(b2sum -l 256 "$file_path" | awk '{print $1}')"
  else
    actual="$(python3 -c 'import hashlib, pathlib, sys; print(hashlib.blake2b(pathlib.Path(sys.argv[1]).read_bytes(), digest_size=32).hexdigest())' "$file_path")"
  fi
  if [[ "$actual" != "$expected" ]]; then
    err "BLAKE2b-256 checksum mismatch for ${file_path}: expected ${expected}, got ${actual}"
  fi
  log "Verified BLAKE2b-256 checksum: ${actual}"
}

install_knots_blake2b() {
  log "Checking XBT Knots ${KNOTS_VERSION}+ (Blake2b-256)..."
  if command -v xbt-knotsd >/dev/null 2>&1; then
    log "Found existing xbt-knotsd: $(xbt-knotsd --version | head -n 1)"
    return 0
  fi

  if [[ -n "$KNOTS_DOWNLOAD_URL" ]]; then
    local tmp_tar="/tmp/xbt-knots-blake2b-${KNOTS_VERSION}.tar.gz"
    log "Downloading verified XBT Knots Blake2b-256 release from ${KNOTS_DOWNLOAD_URL}..."
    run_cmd curl -fsSL "$KNOTS_DOWNLOAD_URL" -o "$tmp_tar"
    if [[ -n "$KNOTS_BLAKE2B" && "$DRY_RUN" != "true" ]]; then
      verify_blake2b_256 "$tmp_tar" "$KNOTS_BLAKE2B"
    fi
    run_cmd tar -xzf "$tmp_tar" -C /usr/local/bin --strip-components=2
    run_cmd rm -f "$tmp_tar"
  else
    warn "KNOTS_DOWNLOAD_URL not provided and xbt-knotsd not found in PATH."
    warn "Install XBT Knots ${KNOTS_VERSION}+ (Blake2b-256) into /usr/local/bin/xbt-knotsd before starting xbt-knots.service."
  fi
}

configure_knots_conf() {
  local conf_path="$DATA_DIR/knots/xbt-knots.conf"
  local rpc_user="arc_xbt_rpc"
  local rpc_pass
  rpc_pass="$(openssl rand -hex 32)"

  log "Writing loopback-isolated xbt-knots.conf -> ${conf_path}"
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would write xbt-knots.conf (server=1, rpcbind=127.0.0.1, rpcport=${RPC_PORT}, blockmaxweight=785000, txindex=1)"
    return 0
  fi

  if [[ -f "$conf_path" ]]; then
    log "Existing ${conf_path} found; preserving credentials."
    return 0
  fi

  cat > "$conf_path" <<EOF
# XBT (Blake2b-256) Knots ${KNOTS_VERSION}+ Node Configuration
# Generated by Arc Mining Pool setup-pool.sh
# Consensus note: 25,920-block (~180-day) coinbase maturity period active from block 979,919.

server=1
daemon=0
txindex=1
blockmaxweight=785000

# Strictly loopback-bound JSON-RPC (never exposed publicly)
rpcuser=${rpc_user}
rpcpassword=${rpc_pass}
rpcbind=127.0.0.1
rpcallowip=127.0.0.1
rpcport=${RPC_PORT}
EOF
  chmod 600 "$conf_path"
  chown "$POOL_USER:$POOL_USER" "$conf_path"

  if [[ ! -f "$CONFIG_DIR/pool.config.json" && -f "$SCRIPT_DIR/pool.config.example.json" ]]; then
    jq --arg user "$rpc_user" --arg pass "$rpc_pass" --arg db "$DATA_DIR/db/pool_metrics.db" \
      '.rpc.rpc_user = $user | .rpc.rpc_pass = $pass | .telemetry.sqlite_db_path = $db' \
      "$SCRIPT_DIR/pool.config.example.json" > "$CONFIG_DIR/pool.config.json"
    chmod 600 "$CONFIG_DIR/pool.config.json"
    chown "$POOL_USER:$POOL_USER" "$CONFIG_DIR/pool.config.json"
    log "Generated ${CONFIG_DIR}/pool.config.json with synced RPC credentials."
  fi
}

install_db_logger() {
  log "Setting up Python virtualenv for db_logger.py..."
  run_cmd cp -f "$SCRIPT_DIR/db_logger.py" "$SCRIPT_DIR/xbt_pow.py" "$SCRIPT_DIR/requirements.txt" /opt/arc-pool/
  run_cmd python3 -m venv /opt/arc-pool/venv
  run_cmd /opt/arc-pool/venv/bin/pip install --quiet --upgrade pip
  run_cmd /opt/arc-pool/venv/bin/pip install --quiet -r /opt/arc-pool/requirements.txt
  run_cmd chown -R "$POOL_USER:$POOL_USER" /opt/arc-pool
}

configure_ufw() {
  if [[ "$ENABLE_UFW" != "true" ]]; then
    log "Skipping UFW firewall configuration (--no-ufw)."
    return 0
  fi
  log "Configuring UFW firewall (allowing ONLY SSH ${SSH_PORT}/tcp and DATUM ${DATUM_PORT}/tcp; denying RPC ${RPC_PORT}/tcp)..."
  run_cmd ufw default deny incoming
  run_cmd ufw default allow outgoing
  run_cmd ufw allow "${SSH_PORT}/tcp" comment "SSH administration"
  run_cmd ufw allow "${DATUM_PORT}/tcp" comment "Arc Pool DATUM Blake2b-256 ingress"
  run_cmd ufw deny "${RPC_PORT}/tcp" comment "Block external XBT Knots RPC"
  run_cmd ufw --force enable
}

install_systemd_units() {
  log "Installing systemd units (xbt-knots.service, xbt-pool.service, xbt-db-logger.service)..."
  if [[ "$DRY_RUN" == "true" ]]; then
    log "[DRY-RUN] Would write /etc/systemd/system/{xbt-knots,xbt-pool,xbt-db-logger}.service and reload systemd."
    return 0
  fi

  cat > /etc/systemd/system/xbt-knots.service <<EOF
[Unit]
Description=XBT Blake2b-256 Knots ${KNOTS_VERSION}+ Node
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${POOL_USER}
Group=${POOL_USER}
ExecStart=/usr/local/bin/xbt-knotsd -datadir=${DATA_DIR}/knots -conf=${DATA_DIR}/knots/xbt-knots.conf
Restart=on-failure
RestartSec=10
LimitNOFILE=65535
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

  cat > /etc/systemd/system/xbt-db-logger.service <<EOF
[Unit]
Description=Arc Mining Pool SQLite Event Logger & Stats API
After=network-online.target

[Service]
Type=simple
User=${POOL_USER}
Group=${POOL_USER}
WorkingDirectory=/opt/arc-pool
Environment=ARC_POOL_API_HOST=127.0.0.1
Environment=ARC_POOL_API_PORT=${API_PORT}
Environment=ARC_POOL_DB_PATH=${DATA_DIR}/db/pool_metrics.db
ExecStart=/opt/arc-pool/venv/bin/python /opt/arc-pool/db_logger.py
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

  cat > /etc/systemd/system/xbt-pool.service <<EOF
[Unit]
Description=Arc Mining Pool Blake2b-256 DATUM Server (ratum-pool)
After=xbt-knots.service xbt-db-logger.service
Requires=xbt-db-logger.service

[Service]
Type=simple
User=${POOL_USER}
Group=${POOL_USER}
WorkingDirectory=/opt/arc-pool
ExecStart=/usr/local/bin/ratum-pool --config ${CONFIG_DIR}/pool.config.json
Restart=always
RestartSec=5
LimitNOFILE=65535
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

  systemctl daemon-reload
  systemctl enable xbt-knots.service xbt-db-logger.service xbt-pool.service
  systemctl restart xbt-db-logger.service
  if command -v xbt-knotsd >/dev/null 2>&1; then
    systemctl restart xbt-knots.service
  else
    warn "xbt-knots.service enabled but not started because /usr/local/bin/xbt-knotsd is not installed yet."
  fi
  if command -v ratum-pool >/dev/null 2>&1; then
    systemctl restart xbt-pool.service
  else
    warn "xbt-pool.service enabled but not started because /usr/local/bin/ratum-pool is not installed yet."
  fi
}

main() {
  check_os
  install_dependencies
  create_service_user
  install_knots_blake2b
  configure_knots_conf
  install_db_logger
  configure_ufw
  install_systemd_units
  log "Pool server provisioning complete."
  log "  DATUM TCP ingress : 0.0.0.0:${DATUM_PORT}"
  log "  Knots JSON-RPC    : 127.0.0.1:${RPC_PORT} (loopback only)"
  log "  Telemetry REST API: http://127.0.0.1:${API_PORT}/api/stats"
}

main
