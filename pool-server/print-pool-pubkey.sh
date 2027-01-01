#!/usr/bin/env bash
# Print the 128-hex ratum-prime pool pubkey. Never prints the private key file.
set -euo pipefail

KEY_FILE="${1:-/var/lib/arc-pool/ratum/ratum-prime.key}"
STATS_URL="${RATUM_PRIME_STATS_URL:-http://127.0.0.1:7153/stats.json}"

if curl -fsS --max-time 3 "$STATS_URL" 2>/dev/null | jq -er '.pool.pubkey | select(test("^[0-9a-fA-F]{128}$"))'; then
  exit 0
fi

if [[ ! -f "$KEY_FILE" ]]; then
  echo "Pool key not found at ${KEY_FILE}. Start ratum-prime once, then rerun." >&2
  echo "Back up ${KEY_FILE} offline. Losing it changes the pubkey pinned by every gateway." >&2
  exit 1
fi

python3 - "$KEY_FILE" <<'PY'
import pathlib, sys
raw = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8").strip()
data = bytes.fromhex(raw)
# ratum-prime.key = sign_pk(32) || sign_sk(64) || box_pk(32) || box_sk(32)
if len(data) != 160:
    raise SystemExit(f"unexpected key length {len(data)} (want 160 bytes)")
print((data[:32] + data[96:128]).hex())
PY

echo "Back up ${KEY_FILE} offline. Losing it changes the pubkey pinned by every gateway." >&2
