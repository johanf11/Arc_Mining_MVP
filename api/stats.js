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

  const poolApiUrl = (process.env.POOL_API_URL || "").trim().replace(/\/+$/, "");
  if (!poolApiUrl) {
    if (process.env.ALLOW_PROTOTYPE_FALLBACK === "false") {
      return res.status(503).json({ error: "POOL_API_URL is not configured" });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(buildPrototypePayload(miner, rawRange));
  }

  try {
    const upstream = new URL(`${poolApiUrl}/api/stats`);
    if (miner) {
      upstream.searchParams.set("miner", miner);
    }
    upstream.searchParams.set("range", rawRange);
    const response = await fetch(upstream.toString(), {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return res.status(response.status).json({
        error: `Upstream pool API returned HTTP ${response.status}`,
      });
    }
    const data = await response.json();
    res.setHeader("Cache-Control", "s-maxage=5, stale-while-revalidate=15");
    return res.status(200).json(data);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to reach AWS pool-server backend",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}
