"""Consumer-focused miner telemetry & payout-window metrics (PRD Phase 2).

Computes `miner_summary`, `hashrate_series`, and per-block maturity fields
(`miner_payout_xbt`, `confirmations`) for `GET /api/stats?miner=...&range=...`.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime, timedelta
from typing import Any

RANGE_CONFIG: dict[str, tuple[int, int]] = {
    "1h": (3600, 300),      # 12 x 5-minute buckets
    "6h": (21600, 300),     # 72 x 5-minute buckets
    "24h": (86400, 900),    # 96 x 15-minute buckets
}

DEFAULT_BLOCK_REWARD_XBT = 3.125
DEFAULT_NETWORK_HASHRATE_THS = 42320.0  # 42.32 PH/s baseline
DEFAULT_XBT_USD_PRICE = 175.0
WARMUP_TARGET_SHARES = 60


def normalize_range(raw: str | None) -> str:
    clean = (raw or "1h").strip().lower()
    if clean in RANGE_CONFIG:
        return clean
    raise ValueError("range must be one of: 1h, 6h, 24h")


def enrich_blocks(blocks: list[dict[str, Any]], tip_height: int) -> list[dict[str, Any]]:
    """Ensure every block item includes `miner_payout_xbt` and `confirmations`."""
    enriched: list[dict[str, Any]] = []
    for blk in blocks:
        item = dict(blk)
        height = int(item.get("height") or 0)
        effective_tip = max(tip_height, height)
        item.setdefault("confirmations", max(0, effective_tip - height))
        if item.get("miner_payout_xbt") is None:
            item["miner_payout_xbt"] = round(float(item.get("reward_xbt") or 0.0), 8)
        enriched.append(item)
    return enriched


def build_miner_summary(
    *,
    workers: list[dict[str, Any]],
    blocks: list[dict[str, Any]],
    pool: dict[str, Any],
    now_ts: float,
    hashrate_ths_5m: float | None = None,
    hashrate_ths_15m: float | None = None,
    hashrate_ths_24h: float | None = None,
) -> dict[str, Any]:
    """Build the consumer-focused `miner_summary` object for a single miner."""
    live_ths = sum(float(w.get("hashrate_ths") or 0.0) for w in workers)
    hs_5m = round(live_ths if hashrate_ths_5m is None else hashrate_ths_5m, 4)
    hs_15m = round(live_ths if hashrate_ths_15m is None else hashrate_ths_15m, 4)
    hs_24h = round(live_ths if hashrate_ths_24h is None else hashrate_ths_24h, 4)

    pool_ths = float(pool.get("total_hashrate_ths") or 0.0)
    explicit_pct = sum(float(w.get("share_percent") or 0.0) for w in workers if w.get("share_percent") is not None)
    if explicit_pct > 0:
        window_share_pct = round(min(100.0, explicit_pct), 4)
    elif pool_ths > 0 and live_ths > 0:
        window_share_pct = round(min(100.0, (live_ths / pool_ths) * 100.0), 4)
    else:
        window_share_pct = 0.0

    accepted_shares_window = sum(
        int(w.get("valid_shares_10m") or 0) for w in workers if w.get("valid_shares_10m") is not None
    )
    if accepted_shares_window == 0 and window_share_pct > 0:
        pool_window_shares = int(pool.get("window_shares") or pool.get("valid_shares_10m") or 0)
        if pool_window_shares > 0:
            accepted_shares_window = max(1, round(pool_window_shares * (window_share_pct / 100.0)))

    if window_share_pct > 0 and accepted_shares_window == 0:
        warmup_pct = 100.0
    else:
        warmup_pct = round(min(100.0, (accepted_shares_window / float(WARMUP_TARGET_SHARES)) * 100.0), 1)

    fee_pct = float(pool.get("datum_fee_percent") or pool.get("pool_fee_percent") or 0.0)
    fee_mult = max(0.0, 1.0 - (fee_pct / 100.0))

    est_next_block_xbt = round(DEFAULT_BLOCK_REWARD_XBT * fee_mult * (window_share_pct / 100.0), 6)

    net_ths = float(os.getenv("ARC_NETWORK_HASHRATE_THS", str(DEFAULT_NETWORK_HASHRATE_THS)))
    xbt_usd = float(os.getenv("ARC_XBT_USD_PRICE", str(DEFAULT_XBT_USD_PRICE)))
    rate_ths = hs_15m if hs_15m > 0 else hs_5m
    est_daily_xbt = round(
        (144.0 * DEFAULT_BLOCK_REWARD_XBT * fee_mult * (rate_ths / net_ths)) if net_ths > 0 else 0.0,
        6,
    )
    est_daily_usd = round(est_daily_xbt * xbt_usd, 2)

    maturing_xbt = 0.0
    spendable_xbt = 0.0
    soonest: dict[str, Any] | None = None
    for blk in blocks:
        payout = float(blk.get("miner_payout_xbt") or blk.get("reward_xbt") or 0.0)
        if blk.get("matured_status"):
            spendable_xbt += payout
        else:
            maturing_xbt += payout
            rem = int(blk.get("blocks_until_mature") or 0)
            if rem > 0 and (soonest is None or rem < soonest["blocks_remaining"]):
                days_rem = float(blk.get("estimated_days_until_mature") or round((rem * 600.0) / 86400.0, 2))
                unlock_dt = datetime.fromtimestamp(now_ts, tz=UTC) + timedelta(days=days_rem)
                soonest = {
                    "block_height": int(blk.get("height") or 0),
                    "amount_xbt": round(payout, 6),
                    "blocks_remaining": rem,
                    "est_days_remaining": days_rem,
                    "est_unlock_date": unlock_dt.strftime("%Y-%m-%d"),
                }

    maturing_xbt = round(maturing_xbt, 6)
    spendable_xbt = round(spendable_xbt, 6)

    return {
        "hashrate_ths_5m": hs_5m,
        "hashrate_ths_15m": hs_15m,
        "hashrate_ths_24h": hs_24h,
        "accepted_shares_window": accepted_shares_window,
        "window_share_pct": window_share_pct,
        "window_warmup_pct": warmup_pct,
        "est_next_block_xbt": est_next_block_xbt,
        "est_daily_xbt": est_daily_xbt,
        "est_daily_usd": est_daily_usd,
        "maturing_xbt": maturing_xbt,
        "maturing_usd": round(maturing_xbt * xbt_usd, 2),
        "spendable_xbt": spendable_xbt,
        "spendable_usd": round(spendable_xbt * xbt_usd, 2),
        "blocks_helped_count": len(blocks),
        "next_unlock": soonest,
    }


def build_hashrate_series(
    *,
    now_ts: float,
    range_window: str,
    bucket_averages: dict[int, float] | None = None,
    fallback_ths: float = 0.0,
    blocks: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Build aligned time-series buckets `{ts, hashrate_ths_avg, block_win?}`."""
    range_sec, bucket_sec = RANGE_CONFIG[range_window]
    end_bucket = int(now_ts // bucket_sec) * bucket_sec
    start_bucket = end_bucket - range_sec + bucket_sec

    block_by_bucket: dict[int, dict[str, Any]] = {}
    for blk in blocks or []:
        ts = float(blk.get("timestamp") or 0.0)
        if ts <= 0:
            continue
        b_ts = int(ts // bucket_sec) * bucket_sec
        if start_bucket <= b_ts <= end_bucket:
            block_by_bucket[b_ts] = {
                "height": int(blk.get("height") or 0),
                "payout_xbt": round(float(blk.get("miner_payout_xbt") or blk.get("reward_xbt") or 0.0), 6),
            }

    series: list[dict[str, Any]] = []
    cur = start_bucket
    while cur <= end_bucket:
        if bucket_averages is not None:
            ths = round(float(bucket_averages.get(cur, 0.0)), 4)
        else:
            ths = round(fallback_ths, 4)
        point: dict[str, Any] = {
            "ts": cur,
            "hashrate_ths_avg": ths,
        }
        if cur in block_by_bucket:
            point["block_win"] = block_by_bucket[cur]
        series.append(point)
        cur += bucket_sec
    return series
