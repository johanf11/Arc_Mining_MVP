/**
 * Vercel Serverless BFF Proxy -> AWS Pool Backend (`pool-server/db_logger.py`)
 *
 * Set `POOL_API_URL` in Vercel environment variables (e.g., https://api.pool.arcxbt.com)
 * to stream live telemetry from the AWS-hosted pool server.
 * When `POOL_API_URL` is unset during rapid UI prototyping, returns a clearly marked
 * `prototype` payload reflecting XBT Blake2b-256 and 25,920-block (~180-day) maturity rules.
 */

import { validateMainnetAddress } from "./_lib/address.js";

const PROTOTYPE_MINER_ADDR = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";

function parseLaunchDate(raw) {
  const text = String(raw || "").trim();
  if (!text || text.startsWith("REPLACE_WITH_")) return null;
  const iso = text.length === 10 ? `${text}T00:00:00Z` : text;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function prototypeFeeFields() {
  const launchMs = parseLaunchDate(process.env.LAUNCH_DATE);
  const days = Number(process.env.LAUNCH_MONTH_DAYS || "30");
  const launchMonthEnds = launchMs == null ? null : launchMs + days * 86400000;
  const inLaunchMonth = launchMs == null || Date.now() < launchMonthEnds;
  const datumBps = inLaunchMonth
    ? Number(process.env.LAUNCH_DATUM_FEE_BPS || "0")
    : Number(process.env.DATUM_FEE_BPS || "100");
  const hostedBps = inLaunchMonth
    ? Number(process.env.LAUNCH_HOSTED_STRATUM_FEE_BPS || "100")
    : Number(process.env.HOSTED_STRATUM_FEE_BPS || "150");
  const upcomingDatum = inLaunchMonth ? Number(process.env.DATUM_FEE_BPS || "100") : null;
  const upcomingHosted = inLaunchMonth ? Number(process.env.HOSTED_STRATUM_FEE_BPS || "150") : null;
  const upcomingStarts = inLaunchMonth && launchMonthEnds != null
    ? new Date(launchMonthEnds).toISOString()
    : null;
  return {
    stratum_endpoint: `${process.env.ARC_POOL_STRATUM_HOST || "stratum.arcxbt.com"}:${process.env.ARC_POOL_STRATUM_PORT || "23334"}`,
    pool_fee_percent: datumBps / 100,
    datum_fee_bps: datumBps,
    datum_fee_percent: datumBps / 100,
    hosted_stratum_fee_bps: hostedBps,
    hosted_stratum_fee_percent: hostedBps / 100,
    fee_schedule: {
      launch_date: launchMs == null ? null : new Date(launchMs).toISOString(),
      launch_month_days: days,
      launch_month_ends: launchMonthEnds == null ? null : new Date(launchMonthEnds).toISOString(),
      current_phase: inLaunchMonth ? "launch_month" : "standard",
      upcoming_phase: inLaunchMonth ? "standard" : null,
      datum: {
        current_bps: datumBps,
        current_percent: datumBps / 100,
        upcoming_bps: upcomingDatum,
        upcoming_percent: upcomingDatum == null ? null : upcomingDatum / 100,
        upcoming_starts: upcomingStarts,
      },
      hosted_stratum: {
        current_bps: hostedBps,
        current_percent: hostedBps / 100,
        upcoming_bps: upcomingHosted,
        upcoming_percent: upcomingHosted == null ? null : upcomingHosted / 100,
        upcoming_starts: upcomingStarts,
      },
    },
  };
}

function buildPrototypePayload(minerFilter, rangeWindow = "1h") {
  const nowSec = Math.floor(Date.now() / 1000);
  const sampleHeight = 980250;
  const maturityBlocks = 25920;
  const sampleBlocks = [
    {
      height: 980120,
      hash: "0000000000000000000b2b9e8f1a4d7c3e6b8a2f1c9d0e4a7b5c3d2e1f0a9b8c",
      miner_address: PROTOTYPE_MINER_ADDR,
      reward_xbt: 3.1285,
      miner_payout_xbt: 0.0154,
      confirmations: sampleHeight - 980120,
      maturity_block_height: 980120 + maturityBlocks,
      matured_status: false,
      blocks_until_mature: 980120 + maturityBlocks - sampleHeight,
      estimated_days_until_mature: Number((((980120 + maturityBlocks - sampleHeight) * 600) / 86400).toFixed(2)),
      maturity_progress_percent: Number((((sampleHeight - 980120) / maturityBlocks) * 100).toFixed(2)),
      timestamp: nowSec - 1800,
    },
  ];
  const sampleWorkers = [
    {
      miner_address: PROTOTYPE_MINER_ADDR,
      worker_name: "m4-macbook",
      hashrate_hs: 19.1e12,
      hashrate_ths: 19.1,
      valid_shares_10m: 42,
      invalid_shares_10m: 0,
      last_share_ts: nowSec - 11,
    },
  ];

  const normalizedFilter = minerFilter ? minerFilter.toLowerCase() : "";
  const workers = normalizedFilter
    ? sampleWorkers.filter((w) => w.miner_address.toLowerCase() === normalizedFilter)
    : sampleWorkers;
  const blocks = normalizedFilter
    ? sampleBlocks.filter((b) => b.miner_address.toLowerCase() === normalizedFilter)
    : sampleBlocks;
  const feeFields = prototypeFeeFields();
  const pool = {
    total_hashrate_hs: workers.reduce((acc, w) => acc + w.hashrate_hs, 0),
    total_hashrate_ths: Number(workers.reduce((acc, w) => acc + w.hashrate_ths, 0).toFixed(4)),
    active_workers: workers.length,
    valid_shares_10m: workers.reduce((acc, w) => acc + w.valid_shares_10m, 0),
    invalid_shares_10m: workers.reduce((acc, w) => acc + w.invalid_shares_10m, 0),
    blocks_mined: blocks.length,
    trailing_window_seconds: 600,
    datum_endpoint: `${process.env.ARC_POOL_DATUM_HOST || "datum.arcxbt.com"}:${process.env.ARC_POOL_DATUM_PORT || "23335"}`,
    ...feeFields,
    charity_split_percent: Number(process.env.ARC_POOL_CHARITY_PERCENT || "0"),
  };

  let miner_summary = null;
  let hashrate_series = [];
  if (normalizedFilter) {
    const liveThs = workers.reduce((acc, w) => acc + w.hashrate_ths, 0);
    const feeMult = Math.max(0, 1 - Number(feeFields.datum_fee_percent || 0) / 100);
    const estDailyXbt = Number(((144 * 3.125 * feeMult * liveThs) / 42320).toFixed(6));
    const maturingXbt = Number(
      blocks.filter((b) => !b.matured_status).reduce((acc, b) => acc + (b.miner_payout_xbt || 0), 0).toFixed(6)
    );
    const spendableXbt = Number(
      blocks.filter((b) => b.matured_status).reduce((acc, b) => acc + (b.miner_payout_xbt || 0), 0).toFixed(6)
    );
    const nextBlk = blocks.find((b) => !b.matured_status) || null;
    miner_summary = {
      hashrate_ths_5m: Number(liveThs.toFixed(4)),
      hashrate_ths_15m: Number(liveThs.toFixed(4)),
      hashrate_ths_24h: Number((liveThs * 0.96).toFixed(4)),
      accepted_shares_window: workers.reduce((acc, w) => acc + w.valid_shares_10m, 0),
      window_share_pct: pool.total_hashrate_ths > 0 ? Number(((liveThs / pool.total_hashrate_ths) * 100).toFixed(4)) : 0,
      window_warmup_pct: 70.0,
      est_next_block_xbt: Number((3.125 * feeMult * (pool.total_hashrate_ths > 0 ? liveThs / pool.total_hashrate_ths : 0)).toFixed(6)),
      est_daily_xbt: estDailyXbt,
      est_daily_usd: Number((estDailyXbt * 175).toFixed(2)),
      maturing_xbt: maturingXbt,
      maturing_usd: Number((maturingXbt * 175).toFixed(2)),
      spendable_xbt: spendableXbt,
      spendable_usd: Number((spendableXbt * 175).toFixed(2)),
      blocks_helped_count: blocks.length,
      next_unlock: nextBlk
        ? {
            block_height: nextBlk.height,
            amount_xbt: nextBlk.miner_payout_xbt,
            blocks_remaining: nextBlk.blocks_until_mature,
            est_days_remaining: nextBlk.estimated_days_until_mature,
            est_unlock_date: new Date((nowSec + nextBlk.estimated_days_until_mature * 86400) * 1000)
              .toISOString()
              .slice(0, 10),
          }
        : null,
    };

    const rangeCfg = rangeWindow === "24h" ? { sec: 86400, bucket: 900 } : rangeWindow === "6h" ? { sec: 21600, bucket: 300 } : { sec: 3600, bucket: 300 };
    const endBucket = Math.floor(nowSec / rangeCfg.bucket) * rangeCfg.bucket;
    const startBucket = endBucket - rangeCfg.sec + rangeCfg.bucket;
    for (let ts = startBucket; ts <= endBucket; ts += rangeCfg.bucket) {
      const point = { ts, hashrate_ths_avg: Number(liveThs.toFixed(4)) };
      const win = blocks.find((b) => Math.floor(b.timestamp / rangeCfg.bucket) * rangeCfg.bucket === ts);
      if (win) {
        point.block_win = { height: win.height, payout_xbt: win.miner_payout_xbt };
      }
      hashrate_series.push(point);
    }
  }

  return {
    status: "ok",
    mode: "prototype",
    notice: "POOL_API_URL is not configured; displaying prototype telemetry. Set POOL_API_URL to your AWS pool-server endpoint for live data.",
    timestamp: nowSec,
    network: {
      chain: "xbt-mainnet",
      pow_algorithm: "blake2b-256",
      template_protocol: "datum",
      knots_min_version: "29.4.3",
      block_max_weight: 785000,
      coinbase_maturity_blocks: maturityBlocks,
      coinbase_maturity_activation_height: 979919,
      coinbase_maturity_days_est: 180.0,
      current_tip_height: sampleHeight,
    },
    pool,
    miner_summary,
    hashrate_series,
    workers,
    blocks,
  };
}

const DEFAULT_MEMPOOL_API_URL = "https://mempool.lazarus-xbt.xyz/api";
const MATURITY_BLOCKS = 25920;

export async function fetchExternalCoinbaseBlocks(minerAddress, fetchImpl = fetch) {
  if (!minerAddress) return [];
  const baseUrl = (process.env.XBT_MEMPOOL_API_URL || DEFAULT_MEMPOOL_API_URL).trim().replace(/\/+$/, "");
  if (!baseUrl) return [];

  try {
    const [tipRes, txsRes] = await Promise.all([
      fetchImpl(`${baseUrl}/blocks/tip/height`, {
        headers: { Accept: "text/plain" },
        signal: AbortSignal.timeout(3500),
      }),
      fetchImpl(`${baseUrl}/address/${encodeURIComponent(minerAddress)}/txs`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(3500),
      }),
    ]);
    if (!txsRes.ok) return [];
    const tipHeight = tipRes.ok ? Number.parseInt((await tipRes.text()).trim(), 10) : NaN;
    const txs = await txsRes.json();
    if (!Array.isArray(txs)) return [];

    const lowerMiner = minerAddress.toLowerCase();
    const out = [];
    for (const tx of txs) {
      if (!tx?.status?.confirmed || !tx?.vin?.[0]?.is_coinbase) continue;
      const height = Number(tx.status.block_height);
      if (!Number.isInteger(height) || height <= 0) continue;

      const vouts = Array.isArray(tx.vout) ? tx.vout : [];
      const minerSats = vouts
        .filter((v) => String(v?.scriptpubkey_address || "").toLowerCase() === lowerMiner)
        .reduce((acc, v) => acc + Number(v?.value || 0), 0);
      if (minerSats <= 0) continue;

      const totalSats = vouts.reduce((acc, v) => acc + Number(v?.value || 0), 0);
      const effectiveTip = Number.isInteger(tipHeight) && tipHeight >= height ? tipHeight : height;
      const confirmations = Math.max(0, effectiveTip - height + 1);
      const maturityHeight = height + MATURITY_BLOCKS;
      const blocksUntilMature = Math.max(0, maturityHeight - effectiveTip);
      const estDays = Number(((blocksUntilMature * 600) / 86400).toFixed(2));
      const progressPct = Number((Math.min(1, confirmations / MATURITY_BLOCKS) * 100).toFixed(2));

      out.push({
        height,
        hash: tx.status.block_hash || "",
        payout_txid: tx.txid || "",
        miner_address: minerAddress,
        reward_xbt: Number((totalSats / 1e8).toFixed(8)),
        miner_payout_xbt: Number((minerSats / 1e8).toFixed(8)),
        confirmations,
        maturity_block_height: maturityHeight,
        matured_status: blocksUntilMature === 0,
        blocks_until_mature: blocksUntilMature,
        estimated_days_until_mature: estDays,
        maturity_progress_percent: progressPct,
        timestamp: Number(tx.status.block_time || 0),
        source: "onchain",
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function mergeExternalBlocksIntoStats(data, externalBlocks, minerAddress) {
  if (!data || !Array.isArray(externalBlocks) || externalBlocks.length === 0) return data;
  const existingBlocks = Array.isArray(data.blocks) ? data.blocks : [];
  const byHeight = new Map();
  for (const b of existingBlocks) {
    if (b && b.height != null) byHeight.set(Number(b.height), b);
  }
  let addedCount = 0;
  for (const ext of externalBlocks) {
    const h = Number(ext.height);
    if (!byHeight.has(h)) {
      byHeight.set(h, ext);
      addedCount += 1;
    }
  }
  if (addedCount === 0) return data;

  const mergedBlocks = Array.from(byHeight.values()).sort((a, b) => Number(b.height) - Number(a.height));
  const lowerMiner = minerAddress ? minerAddress.toLowerCase() : "";
  const minerBlocks = lowerMiner
    ? mergedBlocks.filter((b) => !b.miner_address || String(b.miner_address).toLowerCase() === lowerMiner)
    : mergedBlocks;

  const maturingXbt = Number(
    minerBlocks
      .filter((b) => !b.matured_status)
      .reduce((acc, b) => acc + Number(b.miner_payout_xbt ?? b.reward_xbt ?? 0), 0)
      .toFixed(8)
  );
  const spendableXbt = Number(
    minerBlocks
      .filter((b) => b.matured_status)
      .reduce((acc, b) => acc + Number(b.miner_payout_xbt ?? b.reward_xbt ?? 0), 0)
      .toFixed(8)
  );
  const nextBlk =
    minerBlocks
      .filter((b) => !b.matured_status)
      .sort((a, b) => Number(a.blocks_until_mature ?? 0) - Number(b.blocks_until_mature ?? 0))[0] || null;
  const nowSec = Math.floor(Date.now() / 1000);
  const baseSummary = data.miner_summary && typeof data.miner_summary === "object" ? data.miner_summary : {};

  return {
    ...data,
    blocks: mergedBlocks,
    miner_summary: {
      hashrate_ths_5m: baseSummary.hashrate_ths_5m ?? 0,
      hashrate_ths_15m: baseSummary.hashrate_ths_15m ?? 0,
      hashrate_ths_24h: baseSummary.hashrate_ths_24h ?? 0,
      accepted_shares_window: baseSummary.accepted_shares_window ?? 0,
      window_share_pct: baseSummary.window_share_pct ?? 0,
      window_warmup_pct: baseSummary.window_warmup_pct ?? 0,
      est_next_block_xbt: baseSummary.est_next_block_xbt ?? 0,
      est_daily_xbt: baseSummary.est_daily_xbt ?? 0,
      est_daily_usd: baseSummary.est_daily_usd ?? 0,
      ...baseSummary,
      maturing_xbt: Math.max(Number(baseSummary.maturing_xbt || 0), maturingXbt),
      maturing_usd: Number((Math.max(Number(baseSummary.maturing_xbt || 0), maturingXbt) * 175).toFixed(2)),
      spendable_xbt: Math.max(Number(baseSummary.spendable_xbt || 0), spendableXbt),
      spendable_usd: Number((Math.max(Number(baseSummary.spendable_xbt || 0), spendableXbt) * 175).toFixed(2)),
      blocks_helped_count: Math.max(Number(baseSummary.blocks_helped_count || 0), minerBlocks.length),
      next_unlock:
        baseSummary.next_unlock ||
        (nextBlk
          ? {
              block_height: nextBlk.height,
              amount_xbt: Number(nextBlk.miner_payout_xbt ?? nextBlk.reward_xbt ?? 0),
              blocks_remaining: nextBlk.blocks_until_mature,
              est_days_remaining: nextBlk.estimated_days_until_mature,
              est_unlock_date: new Date((nowSec + Number(nextBlk.estimated_days_until_mature || 0) * 86400) * 1000)
                .toISOString()
                .slice(0, 10),
            }
          : null),
    },
  };
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawMiner = typeof req.query?.miner === "string" ? req.query.miner.trim() : "";
  let miner = "";
  if (rawMiner) {
    const check = validateMainnetAddress(rawMiner, {
      allowLegacyXbt: process.env.ALLOW_LEGACY_XBT_PREFIX === "true",
    });
    if (!check.valid) {
      return res.status(400).json({ error: check.error });
    }
    miner = check.normalized;
  }

  const rawRange = typeof req.query?.range === "string" ? req.query.range.trim().toLowerCase() : "1h";
  if (!["1h", "6h", "24h"].includes(rawRange)) {
    return res.status(400).json({ error: "range must be one of: 1h, 6h, 24h" });
  }

  const shouldLookupOnchain =
    Boolean(miner) &&
    process.env.DISABLE_EXTERNAL_CHAIN_LOOKUP !== "true" &&
    process.env.NODE_ENV !== "test" &&
    !process.env.NODE_TEST_CONTEXT;

  const poolApiUrl = (process.env.POOL_API_URL || "").trim().replace(/\/+$/, "");
  if (!poolApiUrl) {
    if (process.env.ALLOW_PROTOTYPE_FALLBACK === "false") {
      return res.status(503).json({ error: "POOL_API_URL is not configured" });
    }
    let proto = buildPrototypePayload(miner, rawRange);
    if (shouldLookupOnchain) {
      const extBlocks = await fetchExternalCoinbaseBlocks(miner);
      proto = mergeExternalBlocksIntoStats(proto, extBlocks, miner);
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(proto);
  }

  try {
    const upstream = new URL(`${poolApiUrl}/api/stats`);
    if (miner) {
      upstream.searchParams.set("miner", miner);
    }
    upstream.searchParams.set("range", rawRange);
    const extPromise = shouldLookupOnchain ? fetchExternalCoinbaseBlocks(miner) : Promise.resolve([]);
    let response = null;
    try {
      response = await fetch(upstream.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      response = null;
    }
    const extBlocks = await extPromise;
    if (!response || !response.ok) {
      if (extBlocks.length > 0) {
        const degraded = mergeExternalBlocksIntoStats(
          {
            status: "ok",
            mode: "onchain_only",
            timestamp: Math.floor(Date.now() / 1000),
            pool: {
              ...prototypeFeeFields(),
              datum_endpoint: `${process.env.ARC_POOL_DATUM_HOST || "datum.arcxbt.com"}:${process.env.ARC_POOL_DATUM_PORT || "23335"}`,
              total_hashrate_hs: 0,
              total_hashrate_ths: 0,
              active_workers: 0,
              valid_shares_10m: 0,
              invalid_shares_10m: 0,
              blocks_mined: extBlocks.length,
            },
            workers: [],
            blocks: [],
            miner_summary: null,
          },
          extBlocks,
          miner
        );
        res.setHeader("Cache-Control", "s-maxage=5, stale-while-revalidate=15");
        return res.status(200).json(degraded);
      }
      if (response) {
        return res.status(response.status).json({
          error: `Upstream pool API returned HTTP ${response.status}`,
        });
      }
      return res.status(502).json({
        error: "Failed to reach AWS pool-server backend",
      });
    }
    const rawData = await response.json();
    const data = mergeExternalBlocksIntoStats(rawData, extBlocks, miner);
    res.setHeader("Cache-Control", "s-maxage=5, stale-while-revalidate=15");
    return res.status(200).json(data);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to reach AWS pool-server backend",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}
