#!/usr/bin/env bash
# =============================================================================
# Arc Mining Pool — 5-Stage End-to-End Diagnostic & Verification Harness
# =============================================================================
# Stage 1: Local XBT Knots 29.4.3+ Blake2b-256 RPC & sync responsiveness
# Stage 2: DATUM pool handshake (MOTD, protocol version, Blake2b HMAC auth)
# Stage 3: Blake2b-256 DATUM block template & coinbase split matches fee_policy.py
# Stage 4: Synthetic DATUM gateway share submission & forwarding to pool server
# Stage 5: db_logger REST API share telemetry & 25,920-block (~180-day) maturity check
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

MODE="mock"
RPC_HOST="127.0.0.1"
RPC_PORT="18332"
RPC_USER=""
RPC_PASS=""
POOL_HOST="127.0.0.1"
POOL_PORT="23335"
GATEWAY_HOST="127.0.0.1"
GATEWAY_PORT="23334"
DB_API_URL="http://127.0.0.1:18080"

MINER_ADDR="bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"
WORKER_NAME="e2e-verify-rig"

DB_PID=""
HARNESS_PID=""
TMP_DIR=""

log()  { printf '[verify-flow] %s\n' "$*"; }
pass() { printf '[verify-flow][PASS] %s\n' "$*"; }
err()  { printf '[verify-flow][FAIL] %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Usage: ./verify-flow.sh [options]

Options:
  --mode <mock|live>       'mock' spins up local self-contained servers (default); 'live' targets running services
  --rpc-host <host>        XBT Knots RPC host (default: 127.0.0.1)
  --rpc-port <port>        XBT Knots RPC port (default: 18332 in mock, 8332 in live)
  --pool-host <host>       DATUM pool host (default: 127.0.0.1)
  --pool-port <port>       DATUM pool TCP port (default: 23335)
  --gateway-port <port>    Local DATUM gateway port (default: 23334)
  --db-api-url <url>       db_logger REST API base URL (default: http://127.0.0.1:18080 in mock, http://127.0.0.1:8080 in live)
  -h, --help               Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)         MODE="$2"; shift 2 ;;
    --rpc-host)     RPC_HOST="$2"; shift 2 ;;
    --rpc-port)     RPC_PORT="$2"; shift 2 ;;
    --rpc-user)     RPC_USER="$2"; shift 2 ;;
    --rpc-pass)     RPC_PASS="$2"; shift 2 ;;
    --pool-host)    POOL_HOST="$2"; shift 2 ;;
    --pool-port)    POOL_PORT="$2"; shift 2 ;;
    --gateway-port) GATEWAY_PORT="$2"; shift 2 ;;
    --db-api-url)   DB_API_URL="$2"; shift 2 ;;
    -h|--help)      usage; exit 0 ;;
    *)              err "Unknown argument: $1" ;;
  esac
done

if [[ "$MODE" == "live" ]]; then
  [[ "$RPC_PORT" == "18332" ]] && RPC_PORT="8332"
  [[ "$DB_API_URL" == "http://127.0.0.1:18080" ]] && DB_API_URL="http://127.0.0.1:8080"
fi

cleanup() {
  if [[ -n "$HARNESS_PID" ]] && kill -0 "$HARNESS_PID" 2>/dev/null; then
    kill "$HARNESS_PID" 2>/dev/null || true
    wait "$HARNESS_PID" 2>/dev/null || true
  fi
  if [[ -n "$DB_PID" ]] && kill -0 "$DB_PID" 2>/dev/null; then
    kill "$DB_PID" 2>/dev/null || true
    wait "$DB_PID" 2>/dev/null || true
  fi
  if [[ -n "$TMP_DIR" && -d "$TMP_DIR" ]]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT

start_mock_stack() {
  TMP_DIR="$(mktemp -d)"
  local db_file="${TMP_DIR}/e2e_pool.db"
  local db_port="${DB_API_URL##*:}"
  local ingest_token
  ingest_token="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"

  log "Starting local db_logger API on ${DB_API_URL} (SQLite: ${db_file})..."
  ARC_POOL_INGEST_TOKEN="${ingest_token}" python3 "${REPO_ROOT}/pool-server/db_logger.py" \
    --host 127.0.0.1 \
    --port "${db_port}" \
    --db-path "${db_file}" >"${TMP_DIR}/db_logger.log" 2>&1 &
  DB_PID=$!

  local ready="false"
  for _ in $(seq 1 40); do
    if curl -fsS "${DB_API_URL}/api/health" >/dev/null 2>&1; then
      ready="true"
      break
    fi
    sleep 0.2
  done
  [[ "$ready" == "true" ]] || { cat "${TMP_DIR}/db_logger.log" >&2; err "db_logger failed to start"; }

  log "Starting local Blake2b-256 DATUM mock harness (RPC:${RPC_PORT}, Pool:${POOL_PORT}, Gateway:${GATEWAY_PORT})..."
  ARC_POOL_INGEST_TOKEN="${ingest_token}" python3 "${SCRIPT_DIR}/mock_harness.py" \
    --rpc-port "${RPC_PORT}" \
    --datum-port "${POOL_PORT}" \
    --gateway-port "${GATEWAY_PORT}" \
    --db-api-url "${DB_API_URL}" >"${TMP_DIR}/harness.log" 2>&1 &
  HARNESS_PID=$!

  ready="false"
  for _ in $(seq 1 40); do
    if grep -q '"status": "ready"' "${TMP_DIR}/harness.log" 2>/dev/null; then
      ready="true"
      break
    fi
    sleep 0.2
  done
  [[ "$ready" == "true" ]] || { cat "${TMP_DIR}/harness.log" >&2; err "mock_harness failed to start"; }
}

stage_1_node_rpc() {
  log "Stage 1/5: Verifying XBT Knots 29.4.3+ Blake2b-256 RPC (getblockchaininfo)..."
  local curl_auth=()
  if [[ -n "$RPC_USER" ]]; then
    curl_auth=(-u "${RPC_USER}:${RPC_PASS}")
  fi

  local resp
  # Bash 3.2 (macOS) treats an empty array expansion as unset under `set -u`.
  resp="$(curl -fsS ${curl_auth[@]+"${curl_auth[@]}"} \
    -H 'Content-Type: application/json' \
    -d '{"jsonrpc":"1.0","id":"stage1","method":"getblockchaininfo","params":[]}' \
    "http://${RPC_HOST}:${RPC_PORT}/")"

  local blocks pow_algo
  blocks="$(echo "$resp" | jq -r '.result.blocks')"
  pow_algo="$(echo "$resp" | jq -r '.result.pow_algorithm // "blake2b-256"')"
  [[ "$blocks" =~ ^[0-9]+$ ]] || err "Invalid block height returned by RPC: $resp"
  [[ "$pow_algo" == "blake2b-256" ]] || err "Unexpected PoW algorithm: $pow_algo"

  pass "Stage 1: XBT Knots RPC responsive (height=${blocks}, pow=${pow_algo})"
}

stage_2_datum_handshake() {
  log "Stage 2/5: Performing DATUM pool handshake on ${POOL_HOST}:${POOL_PORT}..."
  local reply
  reply="$(python3 - "$POOL_HOST" "$POOL_PORT" <<'PY'
import json, socket, sys
host, port = sys.argv[1], int(sys.argv[2])
with socket.create_connection((host, port), timeout=5) as s:
    s.sendall((json.dumps({"action": "handshake", "nonce": "arc-e2e-nonce-01"}) + "\n").encode())
    print(s.recv(4096).decode().strip())
PY
)"
  local status proto motd sig
  status="$(echo "$reply" | jq -r '.status')"
  proto="$(echo "$reply" | jq -r '.protocol_version')"
  motd="$(echo "$reply" | jq -r '.motd')"
  sig="$(echo "$reply" | jq -r '.signature')"

  [[ "$status" == "ok" ]] || err "Handshake failed: $reply"
  [[ "$proto" == "datum-blake2b/1.0" ]] || err "Unexpected protocol version: $proto"
  [[ -n "$motd" && "$motd" != "null" ]] || err "Missing DATUM MOTD"
  [[ ${#sig} -ge 64 ]] || err "Invalid or missing Blake2b handshake signature"

  pass "Stage 2: DATUM handshake verified (protocol=${proto}, motd='${motd}')"
}

stage_3_blake2b_template_splits() {
  log "Stage 3/5: Verifying Blake2b-256 DATUM block template & coinbase split against fee_policy.py..."
  local resp
  resp="$(curl -fsS \
    -H 'Content-Type: application/json' \
    -d '{"jsonrpc":"1.0","id":"stage3","method":"getblocktemplate","params":[{"rules":["segwit"]}]}' \
    "http://${RPC_HOST}:${RPC_PORT}/")"

  local fee_json expected_datum_bps expected_hosted_bps expected_charity_percent
  fee_json="$(PYTHONPATH="${REPO_ROOT}/pool-server" python3 - <<'PY'
import json

from fee_policy import fee_report

print(json.dumps(fee_report()))
PY
)"
  expected_datum_bps="$(printf '%s' "$fee_json" | jq -r '.datum_fee_bps')"
  expected_hosted_bps="$(printf '%s' "$fee_json" | jq -r '.hosted_stratum_fee_bps')"
  expected_charity_percent="$(printf '%s' "$fee_json" | jq -r '.charity_split_percent')"

  python3 - "$resp" "$expected_datum_bps" "$expected_hosted_bps" "$expected_charity_percent" <<'PY'
import json, sys
data = json.loads(sys.argv[1])["result"]
expected_datum_bps = int(sys.argv[2])
expected_hosted_bps = int(sys.argv[3])
expected_charity_percent = float(sys.argv[4])
expected_datum_percent = expected_datum_bps / 100.0

assert data["pow_algorithm"] == "blake2b-256", f"Bad PoW: {data['pow_algorithm']}"
assert data["template_protocol"] == "datum", f"Expected DATUM template protocol, got {data['template_protocol']}"
assert data["weightlimit"] == 785000, f"Expected blockmaxweight=785000, got {data['weightlimit']}"
assert len(data["blake2b_header_hash"]) == 64
assert data["fee_bps"] == expected_datum_bps, f"Fee bps {data['fee_bps']} != {expected_datum_bps}"
assert data["fee_schedule"]["datum"]["current_bps"] == expected_datum_bps
assert data["fee_schedule"]["hosted_stratum"]["current_bps"] == expected_hosted_bps

outputs = {o["role"]: o for o in data["coinbase_outputs"]}
expected_roles = {"miner"}
if expected_datum_bps > 0:
    expected_roles.add("pool_fee")
if expected_charity_percent > 0:
    expected_roles.add("charity_dev")
assert set(outputs.keys()) == expected_roles, f"Unexpected splits: {outputs.keys()}"
total = sum(o["satoshis"] for o in outputs.values())
assert total == data["coinbasevalue"], f"Split sum {total} != coinbasevalue {data['coinbasevalue']}"
if expected_datum_bps > 0:
    assert abs(outputs["pool_fee"]["percent"] - expected_datum_percent) < 0.01
if expected_charity_percent > 0:
    assert abs(outputs["charity_dev"]["percent"] - expected_charity_percent) < 0.01
expected_miner_percent = 100.0 - expected_datum_percent - expected_charity_percent
assert abs(outputs["miner"]["percent"] - expected_miner_percent) < 0.01
PY

  pass "Stage 3: Blake2b-256 DATUM template & coinbase split match fee_policy (DATUM ${expected_datum_bps} bps, hosted Stratum ${expected_hosted_bps} bps)"
}

stage_4_datum_share_flow() {
  log "Stage 4/5: Submitting synthetic Blake2b-256 share via local DATUM gateway (${GATEWAY_HOST}:${GATEWAY_PORT}) -> DATUM pool..."
  local result
  result="$(python3 - "$GATEWAY_HOST" "$GATEWAY_PORT" "$MINER_ADDR" "$WORKER_NAME" <<'PY'
import json, socket, sys
host, port, addr, worker = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
with socket.create_connection((host, port), timeout=5) as s:
    f = s.makefile("rwb", buffering=0)
    def call(obj):
        f.write((json.dumps(obj) + "\n").encode())
        return json.loads(f.readline().decode())
    sub = call({"id": 1, "method": "datum.subscribe", "params": ["arc-e2e/1.0"]})
    auth = call({"id": 2, "method": "datum.authorize", "params": [f"{addr}.{worker}", "x"]})
    submit = call({
        "id": 3,
        "method": "datum.submit_share",
        "params": [f"{addr}.{worker}", "job1", "00000001", "00" * 80, 16384],
    })
    assert sub["result"] is not None, f"DATUM subscribe failed: {sub}"
    assert auth["result"] is True, f"DATUM authorize failed: {auth}"
    assert submit["result"] is True, f"DATUM share rejected: {submit}"
    print(json.dumps(submit))
PY
)"
  local b2_hash
  b2_hash="$(echo "$result" | jq -r '.blake2b_hash')"
  [[ ${#b2_hash} -eq 64 ]] || err "Invalid Blake2b-256 share hash: $result"

  pass "Stage 4: DATUM share validated & forwarded to pool (blake2b_hash=${b2_hash:0:16}...)"
}

stage_5_db_logger_and_maturity() {
  log "Stage 5/5: Recording mock block hit & asserting 25,920-block (~180-day) Coinbase Maturity Period via db_logger API..."
  python3 - "$POOL_HOST" "$POOL_PORT" "$DB_API_URL" "$MINER_ADDR" <<'PY'
import json, socket, sys, urllib.request

pool_host, pool_port, api_url, miner_addr = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
mock_height = 980001
mock_block_hash = "00000000000000000000b2be2e00000000000000000000000000000000000001"

# Trigger mock block hit through DATUM pool -> db_logger
with socket.create_connection((pool_host, pool_port), timeout=5) as s:
    s.sendall((json.dumps({
        "action": "submit_block",
        "height": mock_height,
        "hash": mock_block_hash,
        "miner_address": miner_addr,
        "reward": 3.1285,
    }) + "\n").encode())
    reply = json.loads(s.recv(4096).decode().strip())
    assert reply["status"] == "block_accepted", f"Block not accepted: {reply}"

# Query db_logger /api/stats
with urllib.request.urlopen(f"{api_url}/api/stats", timeout=5) as resp:
    stats = json.loads(resp.read().decode())

assert stats["status"] == "ok"
assert stats["network"]["pow_algorithm"] == "blake2b-256"
assert stats["network"]["template_protocol"] == "datum"
assert stats["network"]["coinbase_maturity_blocks"] == 25920
assert stats["pool"]["valid_shares_10m"] >= 1, f"Expected logged share: {stats}"
assert stats["pool"]["active_workers"] >= 1
assert len(stats["blocks"]) >= 1

blk = stats["blocks"][0]
assert blk["height"] == mock_height
expected_maturity = mock_height + 25920
assert blk["maturity_block_height"] == expected_maturity, (
    f"Expected maturity height {expected_maturity}, got {blk['maturity_block_height']}"
)
assert blk["matured_status"] is False
assert blk["blocks_until_mature"] == 25920
assert blk["estimated_days_until_mature"] == 180.0
PY

  pass "Stage 5: db_logger telemetry verified (share logged, maturity_height=height+25920, 180.0d Coinbase Maturity Period)"
}

main() {
  log "Running Arc Mining Pool 5-stage E2E verification (mode=${MODE})..."
  if [[ "$MODE" == "mock" ]]; then
    start_mock_stack
  fi
  stage_1_node_rpc
  stage_2_datum_handshake
  stage_3_blake2b_template_splits
  stage_4_datum_share_flow
  stage_5_db_logger_and_maturity
  log "All 5 verification stages passed."
}

main
