// ============================================================================
// ArcXBT — Arc Hash Index Proxy (/api/hash-index)
// Fetches live Blake2b-256 P50 rental median from arc-hash-index.vercel.app
// server-side (avoids browser CORS) with 5-minute edge caching and safe fallback.
// ============================================================================

const UPSTREAM_URL =
  process.env.ARC_HASH_INDEX_URL || "https://arc-hash-index.vercel.app/api/v1/index/latest";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const upstream = await fetch(UPSTREAM_URL, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      throw new Error(`Upstream HTTP ${upstream.status}`);
    }

    const raw = await upstream.json();
    const p50 = Number(raw?.rent_p50_median);
    if (!Number.isFinite(p50) || p50 <= 0) {
      throw new Error("Invalid rent_p50_median from Arc Hash Index");
    }

    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
    return res.status(200).json({
      source: "live",
      rent_p50_median: Math.round(p50),
      max_bid_ceiling: Number.isFinite(Number(raw?.max_bid_ceiling))
        ? Math.round(Number(raw.max_bid_ceiling))
        : null,
      network_yield_native: Number.isFinite(Number(raw?.network_yield_native))
        ? Math.round(Number(raw.network_yield_native))
        : null,
      regime_signal: typeof raw?.regime_signal === "string" ? raw.regime_signal : null,
      snapshot_ts: typeof raw?.snapshot_ts === "string" ? raw.snapshot_ts : null,
    });
  } catch {
    res.setHeader("Cache-Control", "public, s-maxage=60");
    return res.status(200).json({
      source: "fallback",
      rent_p50_median: null,
      max_bid_ceiling: null,
      network_yield_native: null,
      regime_signal: null,
      snapshot_ts: null,
    });
  }
}
