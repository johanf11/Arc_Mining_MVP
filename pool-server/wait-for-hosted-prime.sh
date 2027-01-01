#!/usr/bin/env bash
set -euo pipefail
STATS_URL="${RATUM_PRIME_HOSTED_STATS_URL:-http://127.0.0.1:7155/stats.json}"
for _ in $(seq 1 60); do
  if curl -fsS --max-time 2 "$STATS_URL" >/dev/null 2>&1; then
    exit 0
  fi
  sleep 2
done
echo "hosted ratum-prime stats did not become ready at ${STATS_URL}" >&2
exit 1
