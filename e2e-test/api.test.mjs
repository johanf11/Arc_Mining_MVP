/**
 * Node.js API & Address Validation Test Suite (`node --test e2e-test/api.test.mjs`)
 */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { validateMainnetAddress as validateServerAddr } from "../api/_lib/address.js";
import { validateMainnetAddress as validateClientAddr } from "../public/address.js";
import nodeStatusHandler, {
  TTL_SECONDS,
  _resetMemoryStores,
} from "../api/node-status.js";
import statsHandler, {
  fetchExternalCoinbaseBlocks,
  mergeExternalBlocksIntoStats,
} from "../api/stats.js";
import {
  computeHeroReadinessState,
  computeMiningActivityState,
  detectTunnelMismatch,
} from "../public/my-node-state.js";

const VALID_BECH32 = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const VALID_BECH32M = "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0";
const VALID_P2PKH = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
const VALID_P2SH = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";

const TOKEN_A = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718";
const TOKEN_B = "ffffffffffffffffffffffffffffffffffffffffffffffff";
const PAIR_CODE = "ARC-7K2M";

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function samplePayload(overrides = {}) {
  return {
    schema_version: 1,
    pair_code: PAIR_CODE,
    telemetry_enabled: true,
    miner_address: VALID_BECH32,
    address_type: "p2wpkh",
    worker_name: "m4-macbook",
    node: {
      running: true,
      synced: false,
      progress_pct: 64.2,
      tip_height: 980120,
      mode: "local",
      knots_version: "29.4.3.knots20260508",
    },
    gateway: {
      running: true,
      pool_connected: true,
      pool_mode: "pool",
      pool_host: "datum.arcxbt.com",
      pool_port: 23335,
      ratum_version: "0.1.74",
    },
    stratum: {
      ready: true,
      reachability: "tunnel",
      public_host: "ingress.arcxbt.com",
      public_port: 31422,
      hash_tier: "small",
      password_hint: "d=232830",
    },
    services: {
      knots: "running",
      gateway: "running",
      tunnel: "running",
    },
    error_code: null,
    updated_at: "2026-12-26T21:14:00Z",
    ...overrides,
  };
}

describe("Bitcoin/XBT Mainnet Address Validation (Server & Client parity)", () => {
  for (const [label, fn] of [
    ["server", validateServerAddr],
    ["client", validateClientAddr],
  ]) {
    it(`${label}: accepts bc1q, bc1p, 1..., 3... with valid checksums`, () => {
      assert.equal(fn(VALID_BECH32).valid, true);
      assert.equal(fn(VALID_BECH32).type, "p2wpkh");
      assert.equal(fn(VALID_BECH32M).valid, true);
      assert.equal(fn(VALID_BECH32M).type, "p2tr");
      assert.equal(fn(VALID_P2PKH).valid, true);
      assert.equal(fn(VALID_P2PKH).type, "p2pkh");
      assert.equal(fn(VALID_P2SH).valid, true);
      assert.equal(fn(VALID_P2SH).type, "p2sh");
    });

    it(`${label}: rejects bad checksums and secret material without echoing input`, () => {
      assert.equal(fn("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5").valid, false);
      assert.equal(fn("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb").valid, false);
      const fakeHexKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
      const hexRes = fn(fakeHexKey);
      assert.equal(hexRes.valid, false);
      assert.equal(hexRes.isSecret, true);
      assert.ok(!hexRes.error.includes(fakeHexKey));

      const fakeSeed =
        "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
      const seedRes = fn(fakeSeed);
      assert.equal(seedRes.valid, false);
      assert.equal(seedRes.isSecret, true);
      assert.ok(!seedRes.error.includes("abandon"));
    });
  }
});

describe("POST & GET /api/node-status", () => {
  beforeEach(() => {
    _resetMemoryStores();
    delete process.env.ARC_NODE_STATUS_RATE_LIMIT;
  });

  it("rejects missing, malformed, or query-string bearer tokens with 401", async () => {
    const res1 = mockRes();
    await nodeStatusHandler({ method: "POST", headers: {}, body: samplePayload() }, res1);
    assert.equal(res1.statusCode, 401);

    const res2 = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        query: { token: TOKEN_A },
        body: samplePayload(),
      },
      res2
    );
    assert.equal(res2.statusCode, 401);
  });

  it("rejects invalid schema_version or pair_code with 400", async () => {
    const resSchema = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({ schema_version: 2 }),
      },
      resSchema
    );
    assert.equal(resSchema.statusCode, 400);

    const resCode = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({ pair_code: "ARC-0000" }), // '0' disallowed in alphabet
      },
      resCode
    );
    assert.equal(resCode.statusCode, 400);
  });

  it("binds first write to token hash, enforces 403 on mismatch, and strips unknown/private fields", async () => {
    const dirtyPayload = samplePayload({
      admin_password: "super-secret-password",
      cookie_contents: "__cookie__:deadbeef",
      local_path: "/Users/alice/.arcxbt/knots/.cookie",
      stratum: {
        ready: true,
        reachability: "tunnel",
        public_host: "192.168.1.42", // RFC1918 must be stripped to null
        public_port: 23334,
        hash_tier: "small",
        password_hint: "d=232830",
        extra_secret: "nope",
      },
    });

    const post1 = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: dirtyPayload,
      },
      post1
    );
    assert.equal(post1.statusCode, 200);
    assert.equal(post1.body.ttl_seconds, TTL_SECONDS);

    // Mismatched token must return 403
    const postMismatch = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_B}` },
        body: samplePayload(),
      },
      postMismatch
    );
    assert.equal(postMismatch.statusCode, 403);

    // Matching token updates successfully
    const post2 = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: dirtyPayload,
      },
      post2
    );
    assert.equal(post2.statusCode, 200);

    // GET returns strictly public allowlisted fields, no tokenHash, no unknown fields, no private IP
    const getRes = mockRes();
    await nodeStatusHandler(
      {
        method: "GET",
        query: { code: PAIR_CODE },
        headers: { "x-forwarded-for": "203.0.113.10" },
      },
      getRes
    );
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.pair_code, PAIR_CODE);
    assert.equal(getRes.body.stale, false);
    assert.equal("tokenHash" in getRes.body, false);
    assert.equal("admin_password" in getRes.body, false);
    assert.equal("cookie_contents" in getRes.body, false);
    assert.equal("local_path" in getRes.body, false);
    assert.equal("extra_secret" in getRes.body.stratum, false);
    assert.equal(getRes.body.stratum.public_host, null);
    assert.equal(getRes.body.stratum.public_port, null);
  });

  it("returns 404 for unknown code and 429 when per-IP rate limit is exceeded", async () => {
    const notFound = mockRes();
    await nodeStatusHandler(
      {
        method: "GET",
        query: { code: "ARC-9Z8Y" },
        headers: { "x-forwarded-for": "198.51.100.7" },
      },
      notFound
    );
    assert.equal(notFound.statusCode, 404);

    process.env.ARC_NODE_STATUS_RATE_LIMIT = "3";
    const ip = "198.51.100.99";
    for (let i = 0; i < 3; i++) {
      const r = mockRes();
      await nodeStatusHandler({ method: "GET", query: { code: "ARC-9Z8Y" }, headers: { "x-forwarded-for": ip } }, r);
      assert.equal(r.statusCode, 404);
    }
    const limited = mockRes();
    await nodeStatusHandler({ method: "GET", query: { code: "ARC-9Z8Y" }, headers: { "x-forwarded-for": ip } }, limited);
    assert.equal(limited.statusCode, 429);
    assert.ok(Number(limited.headers["retry-after"]) >= 1);
  });
});

describe("GET /api/stats", () => {
  it("supports Bitcoin/XBT mainnet addresses and rejects invalid addresses", async () => {
    const okRes = mockRes();
    await statsHandler({ method: "GET", query: { miner: VALID_BECH32 } }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.workers.length, 1);
    assert.equal(okRes.body.pool.datum_endpoint, "datum.arcxbt.com:23335");

    const okTaproot = mockRes();
    await statsHandler({ method: "GET", query: { miner: VALID_BECH32M } }, okTaproot);
    assert.equal(okTaproot.statusCode, 200);
    assert.equal(okTaproot.body.workers.length, 0);

    const badRes = mockRes();
    await statsHandler({ method: "GET", query: { miner: "not-an-address" } }, badRes);
    assert.equal(badRes.statusCode, 400);
  });
});

describe("Solo mining telemetry & GET /api/probe-stratum", () => {
  it("persists allowlisted solo mining telemetry and tip_age_sec/serving_templates in /api/node-status", async () => {
    _resetMemoryStores();
    const postRes = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({
          node: {
            running: true,
            synced: true,
            progress_pct: 100,
            tip_height: 988260,
            tip_age_sec: 42,
            mode: "local",
            knots_version: "29.4.3.knots20260508",
          },
          gateway: {
            running: true,
            pool_connected: true,
            serving_templates: true,
            pool_mode: "solo",
            pool_host: "",
            pool_port: 23335,
            ratum_version: "0.1.74",
          },
          mining: {
            handshake_at: "2026-12-30T12:00:00Z",
            last_job_at: "2026-12-30T12:05:00Z",
            accepted_shares_total: 47,
            rejected_stale_shares: 2,
            hashrate_ths_realtime: 102.45,
            last_share_age_sec: 8,
            secret_should_strip: "nope",
          },
        }),
      },
      postRes
    );
    assert.equal(postRes.statusCode, 200);

    const getRes = mockRes();
    await nodeStatusHandler(
      { method: "GET", query: { code: PAIR_CODE }, headers: { "x-forwarded-for": "203.0.113.55" } },
      getRes
    );
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.node.tip_age_sec, 42);
    assert.equal(getRes.body.gateway.serving_templates, true);
    assert.equal(getRes.body.mining.accepted_shares_total, 47);
    assert.equal(getRes.body.mining.rejected_stale_shares, 2);
    assert.equal(getRes.body.mining.hashrate_ths_realtime, 102.45);
    assert.equal(getRes.body.mining.last_nonzero_hashrate_ths, 102.45);
    assert.ok(getRes.body.mining.last_active_at);
    assert.equal(getRes.body.mining.last_share_age_sec, 8);
    assert.equal("secret_should_strip" in getRes.body.mining, false);

    // Subsequent 0-TH/s 60s variance dip must preserve last_active_at & last_nonzero_hashrate_ths
    const dipPost = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({
          mining: {
            handshake_at: null,
            last_job_at: null,
            accepted_shares_total: 47,
            rejected_stale_shares: 2,
            hashrate_ths_realtime: 0,
            last_share_age_sec: null,
          },
        }),
      },
      dipPost
    );
    assert.equal(dipPost.statusCode, 200);
    const dipGet = mockRes();
    await nodeStatusHandler(
      { method: "GET", query: { code: PAIR_CODE }, headers: { "x-forwarded-for": "203.0.113.56" } },
      dipGet
    );
    assert.equal(dipGet.statusCode, 200);
    assert.equal(dipGet.body.mining.hashrate_ths_realtime, 0);
    assert.equal(dipGet.body.mining.last_nonzero_hashrate_ths, 102.45);
    assert.ok(dipGet.body.mining.last_active_at);
  });

  it("rejects loopback/RFC1918/numeric/IPv6-local hosts in /api/probe-stratum and validates live Stratum handshake via probeStratumTcp", async () => {
    const net = await import("node:net");
    const { default: probeHandler, probeStratumTcp, _resetProbeRateLimit } = await import(
      "../api/probe-stratum.js"
    );
    _resetProbeRateLimit();

    for (const badHost of [
      "127.0.0.1",
      "localhost",
      "192.168.1.50",
      "10.0.0.1",
      "2130706433",
      "0x7f000001",
      "[fe80::1]",
      "[fe90::1]",
      "[fd00::1]",
    ]) {
      const r = mockRes();
      await probeHandler({ method: "GET", query: { host: badHost, port: "23334" }, headers: {} }, r);
      assert.equal(r.statusCode, 400);
      assert.equal(r.body.reachable, false);
    }

    // Spin up ephemeral local mock Stratum responder to verify JSON-RPC mining.subscribe parser
    const srv = net.createServer((socket) => {
      socket.once("data", () => {
        socket.write('{"id":1,"result":[[["mining.notify","1"]],"deadbeef",4],"error":null}\n');
      });
    });
    await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const { port } = srv.address();
    try {
      const result = await probeStratumTcp("127.0.0.1", port, 1500);
      assert.equal(result.reachable, true);
      assert.equal(result.tcp_connected, true);
      assert.equal(result.stratum_handshake, true);
    } finally {
      srv.close();
    }
  });

  it("validates gateway.pool_url, parses pool_host:port with clamping, and handles cold-start idle shares", async () => {
    _resetMemoryStores();

    // 1. Reject javascript:/http:/private IPs/userinfo in gateway.pool_url; accept public https://
    for (const badUrl of [
      "javascript:alert(1)",
      "http://pool.lazarus-xbt.xyz",
      "https://192.168.1.10",
      "https://localhost:3000",
      "https://user:pass@pool.lazarus-xbt.xyz",
    ]) {
      _resetMemoryStores();
      const post = mockRes();
      await nodeStatusHandler(
        {
          method: "POST",
          headers: { authorization: `Bearer ${TOKEN_A}` },
          body: samplePayload({
            gateway: {
              running: true,
              pool_connected: true,
              pool_mode: "pool",
              pool_host: "datum.lazarus-xbt.xyz:28915",
              pool_url: badUrl,
              ratum_version: "0.1.74",
            },
          }),
        },
        post
      );
      assert.equal(post.statusCode, 200);
      const get = mockRes();
      await nodeStatusHandler(
        { method: "GET", query: { code: PAIR_CODE }, headers: { "x-forwarded-for": "203.0.113.71" } },
        get
      );
      assert.equal(get.statusCode, 200);
      assert.equal(get.body.gateway.pool_url, null);
      assert.equal(get.body.gateway.pool_host, "datum.lazarus-xbt.xyz");
      assert.equal(get.body.gateway.pool_port, 28915);
    }

    // 2. Accept valid public https:// pool_url, clamp out-of-range embedded port, and handle cold-start idle shares
    _resetMemoryStores();
    const postValid = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({
          gateway: {
            running: true,
            pool_connected: true,
            pool_mode: "pool",
            pool_host: "datum.lazarus-xbt.xyz:99999",
            pool_url: "https://pool.lazarus-xbt.xyz/",
            ratum_version: "0.1.74",
          },
          mining: {
            handshake_at: null,
            last_job_at: null,
            accepted_shares_total: 12,
            rejected_stale_shares: 0,
            hashrate_ths_realtime: 0,
            last_share_age_sec: null,
          },
        }),
      },
      postValid
    );
    assert.equal(postValid.statusCode, 200);

    const getValid = mockRes();
    await nodeStatusHandler(
      { method: "GET", query: { code: PAIR_CODE }, headers: { "x-forwarded-for": "203.0.113.72" } },
      getValid
    );
    assert.equal(getValid.statusCode, 200);
    assert.equal(getValid.body.gateway.pool_url, "https://pool.lazarus-xbt.xyz");
    assert.equal(getValid.body.gateway.pool_host, "datum.lazarus-xbt.xyz");
    assert.equal(getValid.body.gateway.pool_port, 23335);
    assert.equal(getValid.body.mining.accepted_shares_total, 12);
    assert.equal(getValid.body.mining.last_active_at, null);
    assert.equal(getValid.body.mining.last_nonzero_hashrate_ths, 0);
  });

  it("accumulates restart-proof 24h and 14d rolling shares and peak hashrate across gateway restarts", async () => {
    _resetMemoryStores();
    const post1 = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({
          mining: {
            handshake_at: "2026-12-30T16:00:00Z",
            last_job_at: "2026-12-30T16:00:00Z",
            accepted_shares_total: 335,
            rejected_stale_shares: 0,
            hashrate_ths_realtime: 19.1,
            last_share_age_sec: 5,
          },
        }),
      },
      post1
    );
    assert.equal(post1.statusCode, 200);

    // Simulate ratum-gateway restart where session counter resets to 14 at higher hashrate
    const post2 = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({
          mining: {
            handshake_at: "2026-12-30T19:00:00Z",
            last_job_at: "2026-12-30T19:00:00Z",
            accepted_shares_total: 14,
            rejected_stale_shares: 0,
            hashrate_ths_realtime: 51.6,
            last_share_age_sec: 3,
          },
        }),
      },
      post2
    );
    assert.equal(post2.statusCode, 200);

    const getRes = mockRes();
    await nodeStatusHandler(
      { method: "GET", query: { code: PAIR_CODE }, headers: { "x-forwarded-for": "203.0.113.88" } },
      getRes
    );
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.mining.session_shares, 14);
    assert.equal(getRes.body.mining.rolling_24h_shares, 349);
    assert.equal(getRes.body.mining.rolling_14d_shares, 349);
    assert.equal(getRes.body.mining.rolling_24h_peak_ths, 51.6);
    assert.equal(getRes.body.mining.rolling_14d_peak_ths, 51.6);
  });
});

describe("/my-node readiness, Safe-to-Rent Gate 3, and tunnel propagation", () => {
  it("never reports Ready to mine or Mining active when Gate 3 is blocked in Solo/Custom mode", () => {
    const nodeData = samplePayload({
      node: { running: true, synced: true, progress_pct: 100, tip_height: 988636, tip_age_sec: 12, mode: "local" },
      gateway: { running: true, pool_connected: true, serving_templates: true, pool_mode: "solo" },
      mining: { hashrate_ths_realtime: 0, accepted_shares_total: 0, last_job_at: "2027-01-02T12:00:00Z" },
    });
    const activity = computeMiningActivityState({ nodeData, poolStats: null });
    assert.equal(activity.isActivelyMining, false, "idle hasJob with 0 TH/s must not claim active mining");

    const heroBlocked = computeHeroReadinessState({
      nodeData,
      activityState: activity,
      safeToRent: { gate1: true, gate2: true, gate3: false, allPass: false },
      selectedNodeMode: "solo",
    });
    assert.equal(heroBlocked.kind, "local_only_or_unverified");
    assert.equal(heroBlocked.tone, "amber");

    const heroPassed = computeHeroReadinessState({
      nodeData,
      activityState: activity,
      safeToRent: { gate1: true, gate2: true, gate3: true, allPass: true },
      selectedNodeMode: "solo",
    });
    assert.equal(heroPassed.kind, "ready");
    assert.equal(heroPassed.tone, "green");
  });

  it("reports stale_rig instead of Ready to mine or Mining active when shares are stale", () => {
    const nodeData = samplePayload({
      node: { running: true, synced: true, progress_pct: 100, tip_height: 988636, tip_age_sec: 10, mode: "local" },
      gateway: { running: true, pool_connected: true, serving_templates: true, pool_mode: "solo" },
      mining: {
        handshake_at: "2027-01-02T11:50:00Z",
        last_job_at: "2027-01-02T11:50:00Z",
        last_active_at: "2027-01-02T11:55:00Z",
        last_share_age_sec: 245,
        hashrate_ths_realtime: 0,
        accepted_shares_total: 12,
      },
    });
    const activity = computeMiningActivityState({ nodeData, poolStats: null });
    assert.equal(activity.isSoloStale, true);
    assert.equal(activity.isActivelyMining, false);

    const hero = computeHeroReadinessState({
      nodeData,
      activityState: activity,
      safeToRent: { gate1: true, gate2: true, gate3: true, allPass: true },
      selectedNodeMode: "solo",
    });
    assert.equal(hero.kind, "stale_rig");
    assert.equal(hero.tone, "amber");
  });

  it("propagates tunnel public_host/public_port through /api/node-status and detects tunnel mismatch", async () => {
    _resetMemoryStores();
    const postRes = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({
          stratum: {
            ready: true,
            reachability: "tunnel",
            public_host: "0.tcp.ngrok.io",
            public_port: 27721,
            hash_tier: "small",
            password_hint: "x",
          },
          services: { knots: "running", gateway: "running", tunnel: "running" },
        }),
      },
      postRes
    );
    assert.equal(postRes.statusCode, 200);

    const getRes = mockRes();
    await nodeStatusHandler(
      { method: "GET", query: { code: PAIR_CODE }, headers: { "x-forwarded-for": "203.0.113.99" } },
      getRes
    );
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.stratum.reachability, "tunnel");
    assert.equal(getRes.body.stratum.public_host, "0.tcp.ngrok.io");
    assert.equal(getRes.body.stratum.public_port, 27721);
    assert.equal(
      detectTunnelMismatch({
        hostIsLocalOnly: false,
        stratum: getRes.body.stratum,
        services: getRes.body.services,
      }),
      false
    );
    assert.equal(
      detectTunnelMismatch({
        hostIsLocalOnly: false,
        stratum: getRes.body.stratum,
        services: { ...getRes.body.services, tunnel: "stopped" },
      }),
      true
    );
  });

  it("preserves rolling shares and peak hashrate across pairing code changes for the same miner_address", async () => {
    _resetMemoryStores();
    const postOld = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}` },
        body: samplePayload({
          pair_code: "ARC-9G9G",
          worker_name: "m4-macbook",
          mining: {
            handshake_at: "2027-01-02T12:00:00Z",
            last_job_at: "2027-01-02T12:00:00Z",
            accepted_shares_total: 1271,
            rejected_stale_shares: 0,
            hashrate_ths_realtime: 89.13,
            last_share_age_sec: 4,
          },
        }),
      },
      postOld
    );
    assert.equal(postOld.statusCode, 200);

    // New install / new pairing code with same miner_address and 0 session shares
    const postNew = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_B}` },
        body: samplePayload({
          pair_code: "ARC-RM7K",
          worker_name: "Mac",
          mining: {
            handshake_at: null,
            last_job_at: null,
            accepted_shares_total: 0,
            rejected_stale_shares: 0,
            hashrate_ths_realtime: 0,
            last_share_age_sec: null,
          },
        }),
      },
      postNew
    );
    assert.equal(postNew.statusCode, 200);

    const getNew = mockRes();
    await nodeStatusHandler(
      { method: "GET", query: { code: "ARC-RM7K" }, headers: { "x-forwarded-for": "203.0.113.101" } },
      getNew
    );
    assert.equal(getNew.statusCode, 200);
    assert.equal(getNew.body.mining.rolling_24h_shares, 1271);
    assert.equal(getNew.body.mining.rolling_14d_shares, 1271);
    assert.equal(getNew.body.mining.rolling_14d_peak_ths, 89.13);
  });

  it("idempotently merges explicitly linked/legacy pair codes via ?merge= without double counting", async () => {
    _resetMemoryStores();

    const postA = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_A}`, "x-forwarded-for": "203.0.113.110" },
        body: samplePayload({
          pair_code: "ARC-9G9G",
          mining: { accepted_shares_total: 400, hashrate_ths_realtime: 45.5 },
        }),
      },
      postA
    );
    assert.equal(postA.statusCode, 200);

    const postB = mockRes();
    await nodeStatusHandler(
      {
        method: "POST",
        headers: { authorization: `Bearer ${TOKEN_B}`, "x-forwarded-for": "203.0.113.111" },
        body: samplePayload({
          pair_code: "ARC-RM7K",
          mining: { accepted_shares_total: 25, hashrate_ths_realtime: 10.0 },
        }),
      },
      postB
    );
    assert.equal(postB.statusCode, 200);

    const firstGet = mockRes();
    await nodeStatusHandler(
      {
        method: "GET",
        query: { code: "ARC-RM7K", merge: "ARC-9G9G" },
        headers: { "x-forwarded-for": "203.0.113.112" },
      },
      firstGet
    );
    assert.equal(firstGet.statusCode, 200);
    assert.equal(firstGet.body.mining.rolling_14d_shares, 425);
    assert.equal(firstGet.body.mining.rolling_14d_peak_ths, 45.5);

    const secondGet = mockRes();
    await nodeStatusHandler(
      {
        method: "GET",
        query: { code: "ARC-RM7K", merge: "ARC-9G9G" },
        headers: { "x-forwarded-for": "203.0.113.113" },
      },
      secondGet
    );
    assert.equal(secondGet.statusCode, 200);
    assert.equal(secondGet.body.mining.rolling_14d_shares, 425);
  });

  it("fetches and merges on-chain coinbase payouts from external blocks into /api/stats", async () => {
    const mockFetch = async (url) => {
      if (String(url).endsWith("/blocks/tip/height")) {
        return { ok: true, text: async () => "988747" };
      }
      return {
        ok: true,
        json: async () => [
          {
            txid: "tx-coinbase-1",
            vin: [{ is_coinbase: true }],
            vout: [
              { scriptpubkey_address: VALID_BECH32, value: 1026724 },
              { scriptpubkey_address: "bc1qother", value: 311473276 },
            ],
            status: { confirmed: true, block_height: 988448, block_time: 1798739620, block_hash: "bh1" },
          },
        ],
      };
    };

    const extBlocks = await fetchExternalCoinbaseBlocks(VALID_BECH32, mockFetch);
    assert.equal(extBlocks.length, 1);
    assert.equal(extBlocks[0].height, 988448);
    assert.equal(extBlocks[0].miner_payout_xbt, 0.01026724);
    assert.equal(extBlocks[0].confirmations, 300);
    assert.equal(extBlocks[0].source, "onchain");

    const merged = mergeExternalBlocksIntoStats({ blocks: [], miner_summary: null }, extBlocks, VALID_BECH32);
    assert.equal(merged.blocks.length, 1);
    assert.equal(merged.miner_summary.maturing_xbt, 0.01026724);
    assert.equal(merged.miner_summary.blocks_helped_count, 1);
    assert.equal(merged.miner_summary.next_unlock.block_height, 988448);
  });
});


