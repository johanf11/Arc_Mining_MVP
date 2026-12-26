/**
 * Vercel Serverless BFF Proxy -> AWS Pool Backend (`pool-server/db_logger.py`)
 *
 * Set `POOL_API_URL` in Vercel environment variables (e.g., https://api.pool.arcxbt.com)
 * to stream live telemetry from the AWS-hosted pool server.
 * When `POOL_API_URL` is unset during rapid UI prototyping, returns a clearly marked
 * `prototype` payload reflecting XBT Blake2b-256 and 25,920-block (~180-day) maturity rules.
 */

const XBT_ADDR_REGEX = /^xbt1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,59}$/;

function buildPrototypePayload(minerFilter) {
  const nowSec = Math.floor(Date.now() / 1000);
  const sampleHeight = 980250;
  const maturityBlocks = 25920;
  const sampleBlocks = [
    {
      height: 980120,
      hash: "0000000000000000000b2b9e8f1a4d7c3e6b8a2f1c9d0e4a7b5c3d2e1f0a9b8c",
      miner_address: "xbt1qarcx2t0pr0t0type0char2ty0addr000000000000",
      reward_xbt: 3.1285,
      maturity_block_height: 980120 + maturityBlocks,
      matured_status: false,
      blocks_until_mature: 980120 + maturityBlocks - sampleHeight,
      estimated_days_until_mature: Number((((980120 + maturityBlocks - sampleHeight) * 600) / 86400).toFixed(2)),
      maturity_progress_percent: Number((((sampleHeight - 980120) / maturityBlocks) * 100).toFixed(2)),
      timestamp: nowSec - 78000,
    },
  ];
  const sampleWorkers = [
    {
      miner_address: "xbt1qarcx2t0pr0t0type0char2ty0addr000000000000",
      worker_name: "mrr-100th-poc",
      hashrate_hs: 98.4e12,
      hashrate_ths: 98.4,
      valid_shares_10m: 42,
      invalid_shares_10m: 0,
      last_share_ts: nowSec - 11,
    },
  ];

  const workers = minerFilter
    ? sampleWorkers.filter((w) => w.miner_address === minerFilter)
    : sampleWorkers;
  const blocks = minerFilter
    ? sampleBlocks.filter((b) => b.miner_address === minerFilter)
    : sampleBlocks;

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
    pool: {
      total_hashrate_hs: workers.reduce((acc, w) => acc + w.hashrate_hs, 0),
      total_hashrate_ths: Number(workers.reduce((acc, w) => acc + w.hashrate_ths, 0).toFixed(4)),
      active_workers: workers.length,
      valid_shares_10m: workers.reduce((acc, w) => acc + w.valid_shares_10m, 0),
      invalid_shares_10m: workers.reduce((acc, w) => acc + w.invalid_shares_10m, 0),
      blocks_mined: blocks.length,
      trailing_window_seconds: 600,
      datum_endpoint: `${process.env.ARC_POOL_DATUM_HOST || "pool.arcxbt.example"}:${process.env.ARC_POOL_DATUM_PORT || "23335"}`,
      pool_fee_percent: Number(process.env.ARC_POOL_FEE_PERCENT || "0.5"),
      charity_split_percent: Number(process.env.ARC_POOL_CHARITY_PERCENT || "0.5"),
    },
    workers,
    blocks,
  };
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const miner = typeof req.query?.miner === "string" ? req.query.miner.trim() : "";
  if (miner && !XBT_ADDR_REGEX.test(miner)) {
    return res.status(400).json({ error: "Invalid XBT Bech32 miner address (xbt1...)" });
  }

  const poolApiUrl = (process.env.POOL_API_URL || "").trim().replace(/\/+$/, "");
  if (!poolApiUrl) {
    if (process.env.ALLOW_PROTOTYPE_FALLBACK === "false") {
      return res.status(503).json({ error: "POOL_API_URL is not configured" });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json(buildPrototypePayload(miner));
  }

  try {
    const upstream = new URL(`${poolApiUrl}/api/stats`);
    if (miner) {
      upstream.searchParams.set("miner", miner);
    }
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
