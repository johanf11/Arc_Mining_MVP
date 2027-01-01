#!/usr/bin/env bats

setup() {
  REPO_ROOT="$(cd "$(dirname "$BATS_TEST_FILENAME")/.." && pwd)"
  TEST_TMP="$(mktemp -d)"
  VALID_ADDR="bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"
}

teardown() {
  rm -rf "$TEST_TMP"
}

@test "connect-to-pool.sh gates legacy xbt1 addresses behind ALLOW_LEGACY_XBT_PREFIX" {
  local legacy_addr="xbt1qarcx2t0m0ner0test0addr0000000000000000000"

  run bash "$REPO_ROOT/client-onboarding/connect-to-pool.sh" \
    --address "$legacy_addr" --dry-run
  [ "$status" -ne 0 ]
  [[ "$output" == *"Invalid public payout address"* ]]
  [[ "$output" != *"$legacy_addr"* ]]

  run env ALLOW_LEGACY_XBT_PREFIX=true \
    bash "$REPO_ROOT/client-onboarding/connect-to-pool.sh" \
    --address "$legacy_addr" --dry-run
  [ "$status" -eq 0 ]
}

@test "connect-to-pool.sh generates local xbt-knots.conf and DATUM gateway.toml" {
  run bash "$REPO_ROOT/client-onboarding/connect-to-pool.sh" \
    --mode local \
    --address "$VALID_ADDR" \
    --worker "test-macbook" \
    --config-dir "$TEST_TMP/arc" \
    --no-launch
  [ "$status" -eq 0 ]
  [ -f "$TEST_TMP/arc/knots/xbt-knots.conf" ]
  [ -f "$TEST_TMP/arc/gateway.toml" ]
  grep -q "blockmaxweight=785000" "$TEST_TMP/arc/knots/xbt-knots.conf"
  grep -q "rpcbind=127.0.0.1" "$TEST_TMP/arc/knots/xbt-knots.conf"
  grep -q "prune=550" "$TEST_TMP/arc/knots/xbt-knots.conf"
  grep -q "coinbase_address = \"$VALID_ADDR\"" "$TEST_TMP/arc/gateway.toml"
  grep -q "template_protocol = \"datum\"" "$TEST_TMP/arc/gateway.toml"
  grep -q "bind_addr = \"127.0.0.1:23334\"" "$TEST_TMP/arc/gateway.toml"
}

@test "connect-to-pool.sh supports vps mode with systemd unit generation" {
  run bash "$REPO_ROOT/client-onboarding/connect-to-pool.sh" \
    --mode vps \
    --address "$VALID_ADDR" \
    --worker "aws-vps-01" \
    --config-dir "$TEST_TMP/vps" \
    --no-launch
  [ "$status" -eq 0 ]
  [ -f "$TEST_TMP/vps/arc-ratum-gateway.service" ]
  grep -q "bind_addr = \"0.0.0.0:23334\"" "$TEST_TMP/vps/gateway.toml"
}

@test "setup-pool.sh passes dry-run without mutating host" {
  run bash "$REPO_ROOT/pool-server/setup-pool.sh" --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"Pool server provisioning complete."* ]]
  [[ "$output" == *"chown root:arcpool /etc/arc-pool"* ]]
}

@test "provision-lightsail.sh dry-run refuses missing payout address" {
  run bash "$REPO_ROOT/pool-server/provision-lightsail.sh" --dry-run --env "$REPO_ROOT/pool-server/lightsail.env.example"
  [ "$status" -ne 0 ]
  [[ "$output" == *"PAYOUT_ADDRESS"* ]]
}

@test "health-check.sh dry-run prints expected checks" {
  run bash "$REPO_ROOT/pool-server/health-check.sh" --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"tip age"* ]]
}

@test "provision-lightsail.sh dry-run refuses missing payout address" {
  run bash "$REPO_ROOT/pool-server/provision-lightsail.sh" --dry-run --env "$REPO_ROOT/pool-server/lightsail.env.example"
  [ "$status" -ne 0 ]
  [[ "$output" == *"PAYOUT_ADDRESS"* ]]
}

@test "health-check.sh dry-run prints expected checks" {
  run bash "$REPO_ROOT/pool-server/health-check.sh" --dry-run
  [ "$status" -eq 0 ]
  [[ "$output" == *"tip age"* ]]
}

@test "Vercel api/stats.js returns Blake2b-256 DATUM prototype payload when POOL_API_URL is unset" {
  run node --input-type=module -e "
    import handler from '$REPO_ROOT/api/stats.js';
    let code = 0, body = null;
    const res = {
      setHeader() {},
      status(c) { code = c; return this; },
      json(d) { body = d; return this; }
    };
    await handler({ method: 'GET', query: {} }, res);
    if (code !== 200) process.exit(1);
    if (body.mode !== 'prototype') process.exit(2);
    if (body.network.pow_algorithm !== 'blake2b-256') process.exit(3);
    if (body.network.template_protocol !== 'datum') process.exit(4);
    if (body.network.coinbase_maturity_blocks !== 25920) process.exit(5);
    console.log('VERCEL_BFF_OK');
  "
  [ "$status" -eq 0 ]
  [[ "$output" == *"VERCEL_BFF_OK"* ]]
}
