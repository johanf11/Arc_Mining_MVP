/**
 * Vercel Serverless API — Paired 4-Light Node Status Heartbeat (`ADR-009` / `ADR-010`)
 *
 *   POST /api/node-status
 *     - Requires `Authorization: Bearer <48-hex ARC_NODE_STATUS_TOKEN>` header
 *       (never accepts token in query string).
 *     - Validates `pair_code` (`^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$`),
 *       `schema_version === 1`, and public mainnet `miner_address`.
 *     - First write binds `pair_code` to a SHA-256 hash of the bearer token;
 *       subsequent writes require constant-time hash equality (403 on mismatch).
 *     - Enforces strict field allowlist matching `arc-node-installer/lib/status_push.sh`
 *       (strips unknown fields; never persists private IPs, paths, cookies, or secrets).
 *     - Stores records with a 24-hour TTL (Vercel KV / Upstash REST when configured,
 *       with bounded in-memory fallback for local dev/testing).
 *
 *   GET /api/node-status?code=ARC-XXXX
 *     - Strictly validates `code` format.
 *     - Enforces per-IP rate limiting to protect the 20-bit pairing code space.
 *     - Returns strictly public 4-light telemetry JSON + `stale` boolean + `age_seconds`
 *       (never returns token hashes or internal storage metadata).
 */

import crypto from "node:crypto";
import { createClient } from "redis";
import { validateMainnetAddress } from "./_lib/address.js";

export const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const BEARER_TOKEN_REGEX = /^Bearer\s+([0-9a-fA-F]{48})$/;
const WORKER_REGEX = /^[A-Za-z0-9._~-]{0,64}$/;
const VERSION_REGEX = /^[A-Za-z0-9._+-]{1,64}$/;
const ERROR_CODE_REGEX = /^[A-Za-z0-9._-]{1,64}$/;
const PASSWORD_HINT_REGEX = /^[A-Za-z0-9=._-]{1,32}$/;
const HOSTNAME_REGEX = /^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/;

const VALID_ADDRESS_TYPES = new Set([
  "p2wpkh",
  "p2wsh",
  "p2tr",
  "p2pkh",
  "p2sh",
  "legacy-xbt",
  "unknown",
]);
const VALID_NODE_MODES = new Set(["local", "vps"]);
const VALID_POOL_MODES = new Set(["pool", "solo"]);
const VALID_REACHABILITY = new Set(["tunnel", "vps", "lan", "local"]);
const VALID_HASH_TIERS = new Set(["starter", "small", "medium", "large"]);
const VALID_SVC_STATES = new Set(["running", "stopped", "disabled", "unknown"]);

export const TTL_SECONDS = 14 * 24 * 60 * 60; // 14 days (matches TIDES rolling share window)
const TTL_MS = TTL_SECONDS * 1000;
const BUCKET_MS = 6 * 60 * 60 * 1000; // 6-hour UTC buckets (4 = 24h, 56 = 14d)
const BUCKETS_24H = 4;
const BUCKETS_14D = 56;
const STALE_THRESHOLD_MS = 90 * 1000; // 90s (6x 15s heartbeat)
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_MEM_RECORDS = 5000;
const MAX_BODY_BYTES = 16 * 1024;

// In-memory fallback stores (used when KV_REST_API_URL / UPSTASH_REDIS_REST_URL are unset)
const memoryStore = new Map();
const rateLimitStore = new Map();

export function _resetMemoryStores() {
  memoryStore.clear();
  rateLimitStore.clear();
}

let redisClientPromise = null;

async function getRedisClient(attempt = 0) {
  const url = (process.env.REDIS_URL || "").trim();
  if (!url) return null;
  if (!redisClientPromise) {
    const client = createClient({
      url,
      socket: { connectTimeout: 4000 },
    });
    client.on("error", () => {
      // Prevent unhandled error crashes in serverless runtime
    });
    redisClientPromise = client
      .connect()
      .then(() => client)
      .catch((err) => {
        redisClientPromise = null;
        throw err;
      });
  }
  const client = await redisClientPromise;
  if (!client.isOpen) {
    redisClientPromise = null;
    if (attempt >= 1) throw new Error("Redis client disconnected");
    return getRedisClient(attempt + 1);
  }
  return client;
}

function getKvConfig() {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    ""
  ).trim();
  if (url && token) {
    return { url, token };
  }
  return null;
}

async function kvCommand(kv, commandArgs) {
  const res = await fetch(kv.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${kv.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commandArgs),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) {
    throw new Error(`KV REST error HTTP ${res.status}`);
  }
  const data = await res.json();
  return data?.result ?? null;
}

function pruneMemoryStore(now) {
  for (const [k, v] of memoryStore.entries()) {
    if (!v || v.expiresAt <= now) {
      memoryStore.delete(k);
    }
  }
  if (memoryStore.size > MAX_MEM_RECORDS) {
    const excess = memoryStore.size - MAX_MEM_RECORDS;
    let removed = 0;
    for (const k of memoryStore.keys()) {
      memoryStore.delete(k);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

async function getJsonByKey(key, now = Date.now()) {
  const kv = getKvConfig();
  if (kv) {
    const raw = await kvCommand(kv, ["GET", key]);
    if (!raw || typeof raw !== "string") return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || parsed.expiresAt <= now) return null;
      return parsed;
    } catch {
      return null;
    }
  }
  const redis = await getRedisClient();
  if (redis) {
    const raw = await redis.get(key);
    if (!raw || typeof raw !== "string") return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || parsed.expiresAt <= now) return null;
      return parsed;
    } catch {
      return null;
    }
  }
  const rec = memoryStore.get(key);
  if (!rec) return null;
  if (rec.expiresAt <= now) {
    memoryStore.delete(key);
    return null;
  }
  return rec;
}

async function setJsonByKey(key, record, now = Date.now()) {
  const kv = getKvConfig();
  if (kv) {
    await kvCommand(kv, ["SET", key, JSON.stringify(record), "EX", String(TTL_SECONDS)]);
    return;
  }
  const redis = await getRedisClient();
  if (redis) {
    await redis.set(key, JSON.stringify(record), { EX: TTL_SECONDS });
    return;
  }
  pruneMemoryStore(now);
  memoryStore.set(key, record);
}

async function getRecord(pairCode, now = Date.now()) {
  return getJsonByKey(`arc:node-status:${pairCode}`, now);
}

async function setRecord(pairCode, record, now = Date.now()) {
  return setJsonByKey(`arc:node-status:${pairCode}`, record, now);
}

const LEGACY_MINER_PAIR_CODES = Object.freeze({
  bc1q7tvflx8ezn6tufqea8krd9jkan7czpnzqms398: ["ARC-9G9G"],
});

async function getMinerShareHistory(minerAddress, now = Date.now()) {
  if (!minerAddress) return null;
  return getJsonByKey(`arc:miner-shares:${String(minerAddress).trim().toLowerCase()}`, now);
}

const HISTORY_MERGE_VERSION = 3;

async function setMinerShareHistory(
  minerAddress,
  historyBuckets,
  now = Date.now(),
  mergedCodes = [],
  mergeVersion = 0
) {
  if (!minerAddress) return;
  const key = `arc:miner-shares:${String(minerAddress).trim().toLowerCase()}`;
  return setJsonByKey(
    key,
    {
      historyBuckets: Array.isArray(historyBuckets) ? historyBuckets : [],
      mergedCodes: Array.from(new Set(mergedCodes.filter((c) => PAIR_CODE_REGEX.test(c)))),
      mergeVersion,
      updatedAt: now,
      expiresAt: now + TTL_MS,
    },
    now
  );
}

async function getMinerPairCodes(minerAddress, now = Date.now()) {
  if (!minerAddress) return [];
  const norm = String(minerAddress).trim().toLowerCase();
  const stored = await getJsonByKey(`arc:miner-codes:${norm}`, now);
  const seeded = LEGACY_MINER_PAIR_CODES[norm] || [];
  const combined = [
    ...(Array.isArray(stored?.codes) ? stored.codes : []),
    ...seeded,
  ];
  return Array.from(new Set(combined.filter((c) => PAIR_CODE_REGEX.test(c))));
}

async function addMinerPairCode(minerAddress, pairCode, now = Date.now()) {
  if (!minerAddress || !PAIR_CODE_REGEX.test(pairCode)) return;
  const norm = String(minerAddress).trim().toLowerCase();
  const existing = await getMinerPairCodes(norm, now);
  if (existing.includes(pairCode)) return;
  return setJsonByKey(
    `arc:miner-codes:${norm}`,
    {
      codes: [...existing, pairCode],
      updatedAt: now,
      expiresAt: now + TTL_MS,
    },
    now
  );
}

function mergeHistoryBuckets(targetBuckets = [], sourceBuckets = [], now = Date.now()) {
  const currentBucket = Math.floor(now / BUCKET_MS);
  const minBucket = currentBucket - (BUCKETS_14D - 1);
  const map = new Map();
  for (const entry of Array.isArray(targetBuckets) ? targetBuckets : []) {
    if (!entry || typeof entry !== "object") continue;
    const b = Math.floor(Number(entry.b));
    if (!Number.isFinite(b) || b < minBucket || b > currentBucket) continue;
    map.set(b, {
      b,
      s: Math.max(0, Math.floor(Number(entry.s) || 0)),
      p: Math.max(0, Number(entry.p) || 0),
    });
  }
  for (const entry of Array.isArray(sourceBuckets) ? sourceBuckets : []) {
    if (!entry || typeof entry !== "object") continue;
    const b = Math.floor(Number(entry.b));
    if (!Number.isFinite(b) || b < minBucket || b > currentBucket) continue;
    const prev = map.get(b) || { b, s: 0, p: 0 };
    map.set(b, {
      b,
      s: Math.min(10_000_000_000, prev.s + Math.max(0, Math.floor(Number(entry.s) || 0))),
      p: Math.max(prev.p, Number(entry.p) || 0),
    });
  }
  return Array.from(map.values()).sort((a, b) => a.b - b.b);
}

function getClientIp(req) {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim();
  }
  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

async function checkRateLimit(ip, now = Date.now()) {
  const limit = Math.max(
    1,
    Number.parseInt(process.env.ARC_NODE_STATUS_RATE_LIMIT || "30", 10) || 30
  );
  const windowSec = Math.floor(RATE_LIMIT_WINDOW_MS / 1000);
  const bucket = Math.floor(now / RATE_LIMIT_WINDOW_MS);
  const key = `arc:rl:node-status:${ip}:${bucket}`;
  const kv = getKvConfig();

  if (kv) {
    const count = Number(await kvCommand(kv, ["INCR", key]));
    if (count === 1) {
      await kvCommand(kv, ["EXPIRE", key, String(windowSec + 5)]);
    }
    const retryAfter = Math.max(1, windowSec - Math.floor((now % RATE_LIMIT_WINDOW_MS) / 1000));
    return { allowed: count <= limit, retryAfter, remaining: Math.max(0, limit - count) };
  }

  try {
    const redis = await getRedisClient();
    if (redis) {
      const count = Number(await redis.incr(key));
      if (count === 1) {
        await redis.expire(key, windowSec + 5);
      }
      const retryAfter = Math.max(1, windowSec - Math.floor((now % RATE_LIMIT_WINDOW_MS) / 1000));
      return { allowed: count <= limit, retryAfter, remaining: Math.max(0, limit - count) };
    }
  } catch {
    // Fall back to in-memory rate limit bucket if Redis is transiently unreachable
  }

  // Prune stale buckets
  for (const [k, entry] of rateLimitStore.entries()) {
    if (entry.expiresAt <= now) rateLimitStore.delete(k);
  }
  const existing = rateLimitStore.get(key) || {
    count: 0,
    expiresAt: (bucket + 1) * RATE_LIMIT_WINDOW_MS,
  };
  existing.count += 1;
  rateLimitStore.set(key, existing);
  const retryAfter = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    retryAfter,
    remaining: Math.max(0, limit - existing.count),
  };
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token.toLowerCase(), "utf8").digest("hex");
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

/**
 * Reject loopback, RFC1918, CGNAT (100.64.0.0/10), link-local, `.local`,
 * IPv6 ULA/link-local/multicast, numeric/hex IPv4, and filesystem paths.
 */
export function isPrivateOrLocalHost(host) {
  if (typeof host !== "string") return true;
  const h = host.trim();
  if (!h || h.includes("/") || h.includes("\\") || /\s/.test(h)) return true;
  const low = h.toLowerCase();
  if (
    low === "localhost" ||
    low === "localhost." ||
    low.endsWith(".local") ||
    low.startsWith("<") ||
    low === "::" ||
    low === "[::]" ||
    low === "::1" ||
    low === "[::1]" ||
    low.startsWith("::ffff:") ||
    low.startsWith("[::ffff:") ||
    /^\[?fe[89ab][0-9a-f]:/.test(low) ||
    /^\[?f[cd][0-9a-f]{2}:/.test(low) ||
    /^\[?ff[0-9a-f]{2}:/.test(low) ||
    /^\d+$/.test(low) ||
    /^0x[0-9a-f]+$/.test(low)
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(low);
  if (ipv4Match) {
    const [a, b, c, d] = ipv4Match.slice(1).map(Number);
    if ([a, b, c, d].some((n) => n > 255)) return true;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  return !HOSTNAME_REGEX.test(h);
}

function asBool(val, fallback = false) {
  return typeof val === "boolean" ? val : fallback;
}

function asUint(val, fallback = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof val !== "number" || !Number.isFinite(val) || val < 0) return fallback;
  return Math.min(max, Math.floor(val));
}

function asFloat(val, fallback = 0, min = 0, max = 100) {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Number(val.toFixed(2))));
}

function sanitizePublicHttpsUrl(val) {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 256) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname || isPrivateOrLocalHost(parsed.hostname)) return null;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function sanitizePayload(raw, now) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: "Request body must be a JSON object" };
  }
  if (raw.schema_version !== 1) {
    return { error: "Unsupported or missing schema_version (expected 1)" };
  }
  const pairCode = typeof raw.pair_code === "string" ? raw.pair_code.trim() : "";
  if (!PAIR_CODE_REGEX.test(pairCode)) {
    return { error: "Invalid pair_code format (expected ARC-XXXX)" };
  }

  const addrCheck = validateMainnetAddress(raw.miner_address, {
    allowLegacyXbt: process.env.ALLOW_LEGACY_XBT_PREFIX === "true",
  });
  if (!addrCheck.valid) {
    return { error: addrCheck.error };
  }

  const rawAddrType = typeof raw.address_type === "string" ? raw.address_type.trim() : "";
  const addressType = VALID_ADDRESS_TYPES.has(rawAddrType)
    ? rawAddrType
    : addrCheck.type || "unknown";

  const rawWorker = typeof raw.worker_name === "string" ? raw.worker_name.trim() : "";
  const workerName = WORKER_REGEX.test(rawWorker)
    ? rawWorker
    : rawWorker.replace(/[^A-Za-z0-9._~-]/g, "").slice(0, 64);

  const rawNode = raw.node && typeof raw.node === "object" && !Array.isArray(raw.node) ? raw.node : {};
  const nodeRunning = asBool(rawNode.running, false);
  const nodeSynced = asBool(rawNode.synced, false);
  const nodeProgress = asFloat(rawNode.progress_pct, 0, 0, 100);
  const nodeTipHeight = asUint(rawNode.tip_height, 0, 100_000_000);
  const nodeTipAgeSec =
    typeof rawNode.tip_age_sec === "number" && Number.isFinite(rawNode.tip_age_sec) && rawNode.tip_age_sec >= 0
      ? Math.min(365 * 86400, Math.floor(rawNode.tip_age_sec))
      : null;
  const nodeMode = VALID_NODE_MODES.has(rawNode.mode) ? rawNode.mode : "local";
  const rawKnotsVer = typeof rawNode.knots_version === "string" ? rawNode.knots_version.trim() : "";
  const knotsVersion = VERSION_REGEX.test(rawKnotsVer) ? rawKnotsVer : "29.4.3.knots20260508";

  const rawGw =
    raw.gateway && typeof raw.gateway === "object" && !Array.isArray(raw.gateway) ? raw.gateway : {};
  const gwRunning = asBool(rawGw.running, false);
  const gwPoolConnected = asBool(rawGw.pool_connected, false);
  const gwServingTemplates = asBool(rawGw.serving_templates, gwRunning && nodeSynced);
  const poolMode = VALID_POOL_MODES.has(rawGw.pool_mode) ? rawGw.pool_mode : "pool";
  const rawPoolHostFull = typeof rawGw.pool_host === "string" ? rawGw.pool_host.trim() : "";
  let rawPoolHost = rawPoolHostFull;
  let hostEmbeddedPort = 0;
  const hostPortMatch = /^([A-Za-z0-9][A-Za-z0-9.-]{0,252}):(\d{1,5})$/.exec(rawPoolHostFull);
  if (hostPortMatch) {
    rawPoolHost = hostPortMatch[1];
    const parsedEmbedded = Number(hostPortMatch[2]);
    if (parsedEmbedded >= 1 && parsedEmbedded <= 65535) {
      hostEmbeddedPort = parsedEmbedded;
    }
  }
  const poolHost =
    poolMode === "solo"
      ? ""
      : rawPoolHost && !isPrivateOrLocalHost(rawPoolHost)
        ? rawPoolHost
        : "datum.arcxbt.com";
  const rawPoolPort = asUint(rawGw.pool_port, hostEmbeddedPort || 23335, 65535);
  const poolPort = rawPoolPort >= 1 ? rawPoolPort : hostEmbeddedPort || 23335;
  const poolUrl = poolMode === "solo" ? null : sanitizePublicHttpsUrl(rawGw.pool_url);
  const rawRatumVer = typeof rawGw.ratum_version === "string" ? rawGw.ratum_version.trim() : "";
  const ratumVersion = VERSION_REGEX.test(rawRatumVer) ? rawRatumVer : "0.1.74";

  const rawStratum =
    raw.stratum && typeof raw.stratum === "object" && !Array.isArray(raw.stratum) ? raw.stratum : {};
  const stratumReady = asBool(rawStratum.ready, false);
  const reachability = VALID_REACHABILITY.has(rawStratum.reachability)
    ? rawStratum.reachability
    : "local";

  let publicHost = null;
  let publicPort = null;
  if (reachability === "tunnel" || reachability === "vps") {
    const candidateHost =
      typeof rawStratum.public_host === "string" ? rawStratum.public_host.trim() : "";
    if (candidateHost && !isPrivateOrLocalHost(candidateHost)) {
      publicHost = candidateHost;
      const candidatePort = asUint(rawStratum.public_port, 0, 65535);
      if (candidatePort >= 1 && candidatePort <= 65535) {
        publicPort = candidatePort;
      }
    }
  }

  const hashTier = VALID_HASH_TIERS.has(rawStratum.hash_tier) ? rawStratum.hash_tier : "small";
  const rawPwHint =
    typeof rawStratum.password_hint === "string" ? rawStratum.password_hint.trim() : "";
  const passwordHint = PASSWORD_HINT_REGEX.test(rawPwHint) ? rawPwHint : "x";

  const rawMining =
    raw.mining && typeof raw.mining === "object" && !Array.isArray(raw.mining) ? raw.mining : {};
  const parseIsoOrNull = (val) => {
    if (typeof val !== "string" || !val.trim()) return null;
    const ts = Date.parse(val.trim());
    return Number.isFinite(ts) ? new Date(ts).toISOString() : null;
  };
  const mining = {
    handshake_at: parseIsoOrNull(rawMining.handshake_at),
    last_job_at: parseIsoOrNull(rawMining.last_job_at),
    accepted_shares_total: asUint(rawMining.accepted_shares_total, 0, 1_000_000_000),
    rejected_stale_shares: asUint(rawMining.rejected_stale_shares, 0, 1_000_000_000),
    hashrate_ths_realtime: asFloat(rawMining.hashrate_ths_realtime, 0, 0, 1_000_000),
    last_share_age_sec:
      typeof rawMining.last_share_age_sec === "number" &&
      Number.isFinite(rawMining.last_share_age_sec) &&
      rawMining.last_share_age_sec >= 0
        ? Math.min(365 * 86400, Math.floor(rawMining.last_share_age_sec))
        : null,
  };

  const rawSvc =
    raw.services && typeof raw.services === "object" && !Array.isArray(raw.services)
      ? raw.services
      : {};
  const services = {
    knots: VALID_SVC_STATES.has(rawSvc.knots)
      ? rawSvc.knots
      : nodeRunning
        ? "running"
        : "stopped",
    gateway: VALID_SVC_STATES.has(rawSvc.gateway)
      ? rawSvc.gateway
      : gwRunning
        ? "running"
        : "stopped",
    tunnel: VALID_SVC_STATES.has(rawSvc.tunnel)
      ? rawSvc.tunnel
      : reachability === "tunnel"
        ? "running"
        : "disabled",
  };

  let errorCode = null;
  if (typeof raw.error_code === "string" && raw.error_code.trim() && raw.error_code !== "null") {
    const cleaned = raw.error_code.trim();
    errorCode = ERROR_CODE_REGEX.test(cleaned) ? cleaned : "UNKNOWN_ERROR";
  }

  let updatedAt = new Date(now).toISOString();
  if (typeof raw.updated_at === "string" && raw.updated_at.trim()) {
    const parsedTs = Date.parse(raw.updated_at);
    if (Number.isFinite(parsedTs)) {
      updatedAt = new Date(parsedTs).toISOString();
    }
  }

  return {
    payload: {
      schema_version: 1,
      pair_code: pairCode,
      telemetry_enabled: asBool(raw.telemetry_enabled, true),
      miner_address: addrCheck.normalized,
      address_type: addressType,
      worker_name: workerName,
      node: {
        running: nodeRunning,
        synced: nodeSynced,
        progress_pct: nodeProgress,
        tip_height: nodeTipHeight,
        tip_age_sec: nodeTipAgeSec,
        mode: nodeMode,
        knots_version: knotsVersion,
      },
      gateway: {
        running: gwRunning,
        pool_connected: gwPoolConnected,
        serving_templates: gwServingTemplates,
        pool_mode: poolMode,
        pool_host: poolHost,
        pool_port: poolPort,
        pool_url: poolUrl,
        ratum_version: ratumVersion,
      },
      stratum: {
        ready: stratumReady,
        reachability,
        public_host: publicHost,
        public_port: publicPort,
        hash_tier: hashTier,
        password_hint: passwordHint,
      },
      mining,
      services,
      error_code: errorCode,
      updated_at: updatedAt,
    },
  };
}

async function parseJsonBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > MAX_BODY_BYTES) {
        return { error: "Payload too large", status: 413 };
      }
      try {
        return { body: JSON.parse(req.body) };
      } catch {
        return { error: "Malformed JSON body", status: 400 };
      }
    }
    if (typeof req.body === "object" && req.body !== null) {
      return { body: req.body };
    }
    return { error: "Malformed JSON body", status: 400 };
  }

  // Fallback stream reader for raw Node HTTP servers (local dev / tests)
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        resolve({ error: "Payload too large", status: 413 });
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve({ error: "Empty request body", status: 400 });
        return;
      }
      try {
        resolve({ body: JSON.parse(raw) });
      } catch {
        resolve({ error: "Malformed JSON body", status: 400 });
      }
    });
    req.on("error", () => resolve({ error: "Failed to read request body", status: 400 }));
  });
}

function updateHistoryBuckets(prevBuckets, shareDelta, hashrateThs, now) {
  const currentBucket = Math.floor(now / BUCKET_MS);
  const minBucket = currentBucket - (BUCKETS_14D - 1);
  const map = new Map();
  if (Array.isArray(prevBuckets)) {
    for (const entry of prevBuckets) {
      if (!entry || typeof entry !== "object") continue;
      const b = Math.floor(Number(entry.b));
      if (!Number.isFinite(b) || b < minBucket || b > currentBucket) continue;
      const s = Math.max(0, Math.floor(Number(entry.s) || 0));
      const p = Math.max(0, Number(entry.p) || 0);
      map.set(b, { b, s, p });
    }
  }
  const safeDelta = Math.max(0, Math.floor(Number(shareDelta) || 0));
  const safeHr = Math.max(0, Number(Number(hashrateThs || 0).toFixed(2)));
  if (safeDelta > 0 || safeHr > 0 || map.has(currentBucket)) {
    const cur = map.get(currentBucket) || { b: currentBucket, s: 0, p: 0 };
    cur.s = Math.min(10_000_000_000, cur.s + safeDelta);
    cur.p = Math.max(cur.p, safeHr);
    map.set(currentBucket, cur);
  }
  return Array.from(map.values()).sort((a, b) => a.b - b.b);
}

function summarizeHistoryBuckets(buckets, now, sessionShares = 0) {
  const currentBucket = Math.floor(now / BUCKET_MS);
  const min24h = currentBucket - (BUCKETS_24H - 1);
  const min14d = currentBucket - (BUCKETS_14D - 1);
  let shares24h = 0;
  let peak24h = 0;
  let shares14d = 0;
  let peak14d = 0;

  if (Array.isArray(buckets)) {
    for (const entry of buckets) {
      if (!entry || typeof entry !== "object") continue;
      const b = Math.floor(Number(entry.b));
      if (!Number.isFinite(b) || b < min14d || b > currentBucket) continue;
      const s = Math.max(0, Math.floor(Number(entry.s) || 0));
      const p = Math.max(0, Number(entry.p) || 0);
      shares14d += s;
      if (p > peak14d) peak14d = p;
      if (b >= min24h) {
        shares24h += s;
        if (p > peak24h) peak24h = p;
      }
    }
  }

  const safeSession = Math.max(0, Math.floor(Number(sessionShares) || 0));
  return {
    session_shares: safeSession,
    rolling_24h_shares: Math.max(shares24h, safeSession),
    rolling_24h_peak_ths: Number(peak24h.toFixed(2)),
    rolling_14d_shares: Math.max(shares14d, shares24h, safeSession),
    rolling_14d_peak_ths: Number(peak14d.toFixed(2)),
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "POST") {
    // Reject tokens passed in query string; require Authorization: Bearer <48-hex> header strictly.
    if (req.query && ("token" in req.query || "access_token" in req.query || "auth" in req.query)) {
      return res.status(401).json({
        error: "Bearer token must be provided in the Authorization header, never in the query string",
      });
    }

    const authHeader =
      typeof req.headers?.authorization === "string"
        ? req.headers.authorization.trim()
        : typeof req.headers?.Authorization === "string"
          ? req.headers.Authorization.trim()
          : "";
    const tokenMatch = BEARER_TOKEN_REGEX.exec(authHeader);
    if (!tokenMatch) {
      return res.status(401).json({
        error: "Missing or invalid Authorization header (expected Bearer <48-hex token>)",
      });
    }
    const incomingHash = hashToken(tokenMatch[1]);

    const parsed = await parseJsonBody(req);
    if (parsed.error) {
      return res.status(parsed.status || 400).json({ error: parsed.error });
    }

    const now = Date.now();
    const sanitized = sanitizePayload(parsed.body, now);
    if (sanitized.error) {
      return res.status(400).json({ error: sanitized.error });
    }

    const { payload } = sanitized;
    try {
      const existing = await getRecord(payload.pair_code, now);
      if (existing && !constantTimeHexEqual(existing.tokenHash, incomingHash)) {
        return res.status(403).json({ error: "Bearer token mismatch for pairing code" });
      }

      const prevMining = existing?.payload?.mining || {};
      const nextMining = { ...payload.mining };
      const prevActiveMs = prevMining.last_active_at ? Date.parse(prevMining.last_active_at) : NaN;
      const hasPrevActive = Number.isFinite(prevActiveMs) && now - prevActiveMs <= 5 * 60 * 1000;
      const prevAccepted = Number(prevMining.accepted_shares_total || 0);
      const currAccepted = Number(nextMining.accepted_shares_total || 0);
      const sharesIncreased = Boolean(existing) && currAccepted > prevAccepted;
      const isActivelyHashing =
        nextMining.hashrate_ths_realtime > 0 || sharesIncreased;
      const hasActiveSignal =
        isActivelyHashing || Boolean(nextMining.handshake_at || nextMining.last_job_at);

      // Restart-proof share delta: if ratum-gateway restarted (counter dropped), count currAccepted as new session shares
      let shareDelta = 0;
      if (!existing) {
        shareDelta = currAccepted;
      } else if (currAccepted >= prevAccepted) {
        shareDelta = currAccepted - prevAccepted;
      } else {
        shareDelta = currAccepted;
      }

      const historyBuckets = updateHistoryBuckets(
        existing?.historyBuckets,
        shareDelta,
        nextMining.hashrate_ths_realtime,
        now
      );
      const existingMinerHistory = await getMinerShareHistory(payload.miner_address, now);
      const minerBuckets = updateHistoryBuckets(
        existingMinerHistory?.historyBuckets,
        shareDelta,
        nextMining.hashrate_ths_realtime,
        now
      );
      const prevMergedCodes = Array.isArray(existingMinerHistory?.mergedCodes)
        ? existingMinerHistory.mergedCodes
        : [];
      const nextMergedCodes = Array.from(new Set([...prevMergedCodes, payload.pair_code]));
      await setMinerShareHistory(
        payload.miner_address,
        minerBuckets,
        now,
        nextMergedCodes,
        existingMinerHistory?.mergeVersion || 0
      );
      await addMinerPairCode(payload.miner_address, payload.pair_code, now);

      if (isActivelyHashing) {
        nextMining.last_active_at = new Date(now).toISOString();
        nextMining.last_nonzero_hashrate_ths =
          nextMining.hashrate_ths_realtime > 0
            ? nextMining.hashrate_ths_realtime
            : Number(prevMining.last_nonzero_hashrate_ths || 0);
        if (nextMining.last_share_age_sec == null) {
          nextMining.last_share_age_sec = 0;
        }
      } else if (hasPrevActive) {
        nextMining.last_active_at = prevMining.last_active_at;
        nextMining.last_nonzero_hashrate_ths = Number(prevMining.last_nonzero_hashrate_ths || 0);
        const derivedAge = Math.max(0, Math.floor((now - prevActiveMs) / 1000));
        if (nextMining.last_share_age_sec == null) {
          nextMining.last_share_age_sec = derivedAge;
        }
        if (!nextMining.handshake_at && prevMining.handshake_at) {
          nextMining.handshake_at = prevMining.handshake_at;
        }
        if (!nextMining.last_job_at && prevMining.last_job_at) {
          nextMining.last_job_at = prevMining.last_job_at;
        }
      } else if (hasActiveSignal) {
        nextMining.last_active_at = new Date(now).toISOString();
        nextMining.last_nonzero_hashrate_ths = Number(prevMining.last_nonzero_hashrate_ths || 0);
      } else {
        nextMining.last_active_at = null;
        nextMining.last_nonzero_hashrate_ths = 0;
      }

      const codeSummary = summarizeHistoryBuckets(historyBuckets, now, currAccepted);
      const minerSummary = summarizeHistoryBuckets(minerBuckets, now, currAccepted);
      const rollingSummary = {
        session_shares: codeSummary.session_shares,
        rolling_24h_shares: Math.max(codeSummary.rolling_24h_shares, minerSummary.rolling_24h_shares),
        rolling_24h_peak_ths: Math.max(codeSummary.rolling_24h_peak_ths, minerSummary.rolling_24h_peak_ths),
        rolling_14d_shares: Math.max(codeSummary.rolling_14d_shares, minerSummary.rolling_14d_shares),
        rolling_14d_peak_ths: Math.max(codeSummary.rolling_14d_peak_ths, minerSummary.rolling_14d_peak_ths),
      };
      const mergedPayload = {
        ...payload,
        mining: {
          ...nextMining,
          ...rollingSummary,
        },
      };

      const record = {
        tokenHash: existing ? existing.tokenHash : incomingHash,
        payload: mergedPayload,
        historyBuckets,
        receivedAt: now,
        expiresAt: now + TTL_MS,
      };
      await setRecord(payload.pair_code, record, now);

      return res.status(200).json({
        status: "ok",
        pair_code: payload.pair_code,
        ttl_seconds: TTL_SECONDS,
        updated_at: payload.updated_at,
      });
    } catch {
      return res.status(503).json({ error: "Node status store temporarily unavailable" });
    }
  }

  if (req.method === "GET") {
    const rawCode = typeof req.query?.code === "string" ? req.query.code.trim().toUpperCase() : "";
    if (!PAIR_CODE_REGEX.test(rawCode)) {
      return res.status(400).json({ error: "Invalid or missing pairing code (expected ARC-XXXX)" });
    }

    const now = Date.now();
    const ip = getClientIp(req);
    try {
      const rl = await checkRateLimit(ip, now);
      res.setHeader("X-RateLimit-Remaining", String(rl.remaining));
      if (!rl.allowed) {
        res.setHeader("Retry-After", String(rl.retryAfter));
        return res.status(429).json({
          error: "Too many pairing code lookups. Please wait a moment and try again.",
        });
      }

      const record = await getRecord(rawCode, now);
      if (!record || !record.payload) {
        return res.status(404).json({
          error: "Pairing code not found or expired (14d TTL)",
        });
      }

      const ageMs = Math.max(0, now - Number(record.receivedAt || now));
      const stale = ageMs > STALE_THRESHOLD_MS;
      const sessionShares = stale ? 0 : record.payload?.mining?.accepted_shares_total || 0;
      const codeSummary = summarizeHistoryBuckets(record.historyBuckets, now, sessionShares);
      const minerAddr = record.payload.miner_address;
      const minerHistory = await getMinerShareHistory(minerAddr, now);
      const sameVersion = minerHistory?.mergeVersion === HISTORY_MERGE_VERSION;
      let minerBuckets = Array.isArray(minerHistory?.historyBuckets) ? minerHistory.historyBuckets : [];
      const mergedCodes = new Set(
        Array.isArray(minerHistory?.mergedCodes) ? minerHistory.mergedCodes : []
      );
      if (!sameVersion && minerAddr) {
        const legacyForAddr = LEGACY_MINER_PAIR_CODES[minerAddr.toLowerCase()] || [];
        for (const lc of legacyForAddr) mergedCodes.delete(lc);
      }
      let historyDirty = !sameVersion;

      if (minerAddr) {
        const queryMerge = typeof req.query?.merge === "string"
          ? req.query.merge.split(",").map((c) => c.trim().toUpperCase()).filter((c) => PAIR_CODE_REGEX.test(c))
          : [];
        const linkedCodes = Array.from(
          new Set([...(await getMinerPairCodes(minerAddr, now)), ...queryMerge, rawCode])
        );
        for (const linkedCode of linkedCodes) {
          if (mergedCodes.has(linkedCode)) continue;
          const linkedRecord = linkedCode === rawCode ? record : await getRecord(linkedCode, now);
          if (
            linkedRecord?.payload?.miner_address &&
            linkedRecord.payload.miner_address.toLowerCase() === minerAddr.toLowerCase()
          ) {
            minerBuckets = mergeHistoryBuckets(minerBuckets, linkedRecord.historyBuckets, now);
            mergedCodes.add(linkedCode);
            historyDirty = true;
          }
        }
        if (historyDirty) {
          await setMinerShareHistory(
            minerAddr,
            minerBuckets,
            now,
            Array.from(mergedCodes),
            HISTORY_MERGE_VERSION
          );
          await addMinerPairCode(minerAddr, rawCode, now);
        }
      }

      const minerSummary = summarizeHistoryBuckets(minerBuckets, now, sessionShares);
      const rollingSummary = {
        session_shares: codeSummary.session_shares,
        rolling_24h_shares: Math.max(codeSummary.rolling_24h_shares, minerSummary.rolling_24h_shares),
        rolling_24h_peak_ths: Math.max(codeSummary.rolling_24h_peak_ths, minerSummary.rolling_24h_peak_ths),
        rolling_14d_shares: Math.max(codeSummary.rolling_14d_shares, minerSummary.rolling_14d_shares),
        rolling_14d_peak_ths: Math.max(codeSummary.rolling_14d_peak_ths, minerSummary.rolling_14d_peak_ths),
      };

      return res.status(200).json({
        ...record.payload,
        mining: {
          ...(record.payload.mining || {}),
          ...rollingSummary,
        },
        stale,
        age_seconds: Math.floor(ageMs / 1000),
      });
    } catch {
      return res.status(503).json({ error: "Node status store temporarily unavailable" });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed" });
}
