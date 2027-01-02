"""Adapter translating `iohzrd/ratum` (`ratum-prime`) `/stats.json` & `/block.json`
into the canonical Arc Mining Pool `/api/stats` telemetry schema.

Supports:
  - Standard `ratum-prime` `--stats-listen` JSON payloads (hashrate, workers/clients/miners,
    valid/invalid shares, tip height, blocks).
  - Enforces XBT Knots 29.4.3+ Blake2b-256 metadata and 25,920-block (~180-day)
    Coinbase Maturity Period calculations on all reported blocks.
"""

from __future__ import annotations

import json
import math
import os
import time
import urllib.request
from typing import Any

from fee_policy import fee_report
from miner_metrics import (
    build_hashrate_series,
    build_miner_summary,
    enrich_blocks,
    normalize_range,
)
from xbt_pow import (
    BLOCK_MAX_WEIGHT,
    COINBASE_MATURITY_ACTIVATION_HEIGHT,
    COINBASE_MATURITY_BLOCKS,
    KNOTS_MIN_VERSION,
    POW_ALGORITHM,
    compute_maturity_height,
    estimate_maturity_days,
    validate_xbt_address,
)


def _split_user_worker(raw_user: str) -> tuple[str, str]:
    """Split `<address>.<worker>` (with optional `~modifier`) into `(address, worker_name)`."""
    clean = (raw_user or "").strip()
    if "~" in clean:
        clean = clean.split("~", 1)[0]
    if "." in clean:
        addr, worker = clean.split(".", 1)
        return addr.strip(), (worker.strip() or "default")
    return clean, "default"


def _to_float(value: Any, default: float = 0.0) -> float:
    try:
        num = float(value)
        return num if math.isfinite(num) else default
    except (TypeError, ValueError):
        return default


def _to_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def adapt_ratum_prime_stats(
    raw_stats: dict[str, Any],
    raw_blocks: list[dict[str, Any]] | dict[str, Any] | None = None,
    miner_address: str | None = None,
    *,
    allow_legacy_xbt: bool = False,
    range_window: str = "1h",
) -> dict[str, Any]:
    """Normalize a `ratum-prime` `/stats.json` (and optional `/block.json`) response
    into Arc Mining Pool's canonical `/api/stats` response structure.
    """
    range_key = normalize_range(range_window)
    now_ts = time.time()
    network_obj = raw_stats.get("network") if isinstance(raw_stats.get("network"), dict) else {}
    window_obj = raw_stats.get("window") if isinstance(raw_stats.get("window"), dict) else {}
    hashrate_obj = raw_stats.get("hashrate") if isinstance(raw_stats.get("hashrate"), dict) else {}
    blocks_obj = raw_stats.get("blocks") if isinstance(raw_stats.get("blocks"), dict) else {}

    tip_height = _to_int(
        raw_stats.get("current_tip_height")
        or raw_stats.get("tip_height")
        or network_obj.get("tip_height")
        or raw_stats.get("height")
        or raw_stats.get("block_height"),
        0,
    )

    raw_workers = (
        raw_stats.get("workers")
        or raw_stats.get("miners")
        or raw_stats.get("clients")
        or window_obj.get("miners")
        or []
    )
    if isinstance(raw_workers, dict):
        # Some ratum-prime builds key workers by username string
        expanded = []
        for user_key, entry in raw_workers.items():
            if isinstance(entry, dict):
                merged = dict(entry)
                merged.setdefault("username", user_key)
                expanded.append(merged)
        raw_workers = expanded

    normalized_filter = miner_address.strip().lower() if miner_address else None
    workers: list[dict[str, Any]] = []
    total_hs = 0.0
    total_valid = 0
    total_invalid = 0

    for item in raw_workers if isinstance(raw_workers, list) else []:
        if not isinstance(item, dict):
            continue
        if item.get("miner_address"):
            addr = str(item["miner_address"]).strip()
            worker_name = str(item.get("worker_name") or item.get("worker") or "default").strip()
        elif item.get("identity"):
            addr, worker_name = _split_user_worker(str(item["identity"]))
        else:
            addr, worker_name = _split_user_worker(
                str(item.get("username") or item.get("user") or item.get("address") or "")
            )
        if not validate_xbt_address(addr, allow_legacy_xbt=allow_legacy_xbt):
            continue
        if normalized_filter and addr.lower() != normalized_filter:
            continue

        if "hashrate_hs" in item:
            hs = max(0.0, _to_float(item.get("hashrate_hs")))
        elif "hashrate_ths" in item:
            hs = max(0.0, _to_float(item.get("hashrate_ths"))) * 1e12
        else:
            hs = max(0.0, _to_float(item.get("hashrate")))

        share_count_keys = ("valid_shares_10m", "valid_shares", "shares_accepted", "shares")
        has_share_count = any(item.get(key) is not None for key in share_count_keys)
        valid_cnt = None
        if has_share_count:
            valid_cnt = max(
                0,
                _to_int(
                    item.get("valid_shares_10m")
                    if item.get("valid_shares_10m") is not None
                    else item.get("valid_shares")
                    if item.get("valid_shares") is not None
                    else item.get("shares_accepted")
                    if item.get("shares_accepted") is not None
                    else item.get("shares"),
                    0,
                ),
            )
        invalid_cnt = max(
            0,
            _to_int(
                item.get("invalid_shares_10m")
                if item.get("invalid_shares_10m") is not None
                else item.get("invalid_shares")
                if item.get("invalid_shares") is not None
                else item.get("shares_rejected"),
                0,
            ),
        )
        last_ts = _to_float(item.get("last_share_ts") or item.get("last_share"), now_ts)
        share_percent = item.get("share_percent")
        window_work = item.get("work")

        total_hs += hs
        if valid_cnt is not None:
            total_valid += valid_cnt
        total_invalid += invalid_cnt
        worker = {
            "miner_address": addr,
            "worker_name": worker_name or "default",
            "hashrate_hs": round(hs, 2),
            "hashrate_ths": round(hs / 1e12, 6),
            "valid_shares_10m": valid_cnt,
            "invalid_shares_10m": invalid_cnt,
            "last_share_ts": last_ts,
        }
        if share_percent is not None:
            worker["share_percent"] = round(_to_float(share_percent), 4)
        if window_work is not None:
            worker["window_work"] = str(window_work)
        workers.append(worker)

    # Fall back to aggregate pool hashrate if ratum-prime only reports top-level totals
    if not workers and not normalized_filter:
        top_hs = max(
            0.0,
            _to_float(
                raw_stats.get("hashrate_hs")
                or hashrate_obj.get("pool_hs")
                or raw_stats.get("hashrate")
            ),
        )
        if top_hs > 0:
            total_hs = top_hs
        total_valid = max(
            0,
            _to_int(
                raw_stats.get("valid_shares_10m")
                or raw_stats.get("shares_accepted")
                or window_obj.get("shares"),
                0,
            ),
        )

    # ratum-prime v0.1.74 reports window.shares for the pool, and per-miner work /
    # share_percent. It does not report per-miner share counts.
    if workers and all(worker.get("valid_shares_10m") is None for worker in workers):
        if window_obj.get("shares") is not None:
            total_valid = max(0, _to_int(window_obj.get("shares"), 0))
        total_invalid = max(
            0,
            _to_int(raw_stats.get("invalid_shares_10m") or raw_stats.get("shares_rejected"), 0),
        )

    # Normalize blocks from raw_blocks (/block.json) or raw_stats["blocks"]
    block_source: list[Any] = []
    if isinstance(raw_blocks, list):
        block_source = raw_blocks
    elif isinstance(raw_blocks, dict):
        if isinstance(raw_blocks.get("blocks"), list):
            block_source = raw_blocks["blocks"]
        elif "height" in raw_blocks:
            block_source = [raw_blocks]
    elif isinstance(raw_stats.get("blocks"), list):
        block_source = raw_stats["blocks"]
    elif isinstance(blocks_obj.get("recent"), list):
        block_source = blocks_obj["recent"]

    blocks: list[dict[str, Any]] = []
    for blk in block_source:
        if not isinstance(blk, dict):
            continue
        height = _to_int(blk.get("height"), -1)
        if height < 0:
            continue
        addr = str(blk.get("miner_address") or blk.get("address") or blk.get("finder") or "").strip()
        if not addr and blk.get("username"):
            addr, _ = _split_user_worker(str(blk["username"]))
        if not addr and blk.get("identity"):
            addr, _ = _split_user_worker(str(blk["identity"]))
        if normalized_filter and addr.lower() != normalized_filter:
            continue

        maturity_height = _to_int(blk.get("maturity_block_height"), compute_maturity_height(height))
        effective_tip = max(tip_height, height)
        remaining = max(0, maturity_height - effective_tip)
        matured = bool(blk.get("matured_status")) or remaining == 0
        progress_pct = round(
            min(
                100.0,
                ((COINBASE_MATURITY_BLOCKS - remaining) / COINBASE_MATURITY_BLOCKS) * 100.0,
            ),
            2,
        )
        if blk.get("reward_xbt") is not None or blk.get("reward") is not None:
            reward_xbt = _to_float(
                blk.get("reward_xbt") if blk.get("reward_xbt") is not None else blk.get("reward"),
                3.125,
            )
        elif blk.get("paid_to_split") is not None or blk.get("paid_to_pool") is not None:
            reward_sats = _to_int(blk.get("paid_to_split"), 0) + _to_int(blk.get("paid_to_pool"), 0)
            reward_xbt = reward_sats / 100_000_000.0
        else:
            reward_xbt = 3.125
        blocks.append(
            {
                "height": height,
                "hash": str(blk.get("hash") or blk.get("block_hash") or ""),
                "miner_address": addr,
                "reward_xbt": reward_xbt,
                "miner_payout_xbt": reward_xbt,
                "confirmations": max(0, effective_tip - height),
                "maturity_block_height": maturity_height,
                "matured_status": matured,
                "blocks_until_mature": remaining,
                "estimated_days_until_mature": estimate_maturity_days(remaining),
                "maturity_progress_percent": progress_pct,
                "timestamp": _to_float(blk.get("timestamp") or blk.get("found_at"), now_ts),
            }
        )

    blocks = enrich_blocks(blocks, tip_height)
    blocks.sort(key=lambda b: b["height"], reverse=True)

    pool_payload = {
        "total_hashrate_hs": round(total_hs, 2),
        "total_hashrate_ths": round(total_hs / 1e12, 6),
        "active_workers": len(workers),
        "valid_shares_10m": total_valid,
        "window_shares": (
            _to_int(window_obj.get("shares"), total_valid)
            if window_obj.get("shares") is not None
            else total_valid
        ),
        "invalid_shares_10m": total_invalid,
        "blocks_mined": len(blocks),
        "trailing_window_seconds": int(os.getenv("ARC_POOL_HASHRATE_WINDOW_SEC", "600")),
        "datum_endpoint": f"{os.getenv('ARC_POOL_DATUM_HOST', 'datum.arcxbt.com')}:{os.getenv('ARC_POOL_DATUM_PORT', '23335')}",
        **fee_report(),
    }

    miner_summary = None
    hashrate_series: list[dict[str, Any]] = []
    if normalized_filter:
        miner_summary = build_miner_summary(
            workers=workers,
            blocks=blocks,
            pool=pool_payload,
            now_ts=now_ts,
        )
        hashrate_series = build_hashrate_series(
            now_ts=now_ts,
            range_window=range_key,
            fallback_ths=miner_summary["hashrate_ths_5m"],
            blocks=blocks,
        )

    return {
        "status": "ok",
        "mode": "live",
        "source": "ratum-prime",
        "timestamp": now_ts,
        "network": {
            "chain": "xbt-mainnet",
            "pow_algorithm": POW_ALGORITHM,
            "template_protocol": "datum",
            "knots_min_version": KNOTS_MIN_VERSION,
            "block_max_weight": BLOCK_MAX_WEIGHT,
            "coinbase_maturity_blocks": COINBASE_MATURITY_BLOCKS,
            "coinbase_maturity_activation_height": COINBASE_MATURITY_ACTIVATION_HEIGHT,
            "coinbase_maturity_days_est": 180.0,
            "current_tip_height": tip_height,
        },
        "pool": pool_payload,
        "miner_summary": miner_summary,
        "hashrate_series": hashrate_series,
        "workers": workers,
        "blocks": blocks,
    }


def fetch_ratum_prime_stats(
    base_url: str,
    miner_address: str | None = None,
    timeout: float = 3.0,
    *,
    allow_legacy_xbt: bool = False,
    merge_hosted: bool = True,
    range_window: str = "1h",
) -> dict[str, Any]:
    """Fetch `/stats.json` (and optionally `/block.json`) from a `ratum-prime` instance."""
    clean_base = base_url.rstrip("/")
    stats_url = clean_base if clean_base.endswith(".json") else f"{clean_base}/stats.json"
    req = urllib.request.Request(stats_url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw_stats = json.loads(resp.read().decode("utf-8"))

    # ratum-prime `/block.json` requires `hash=` or `height=`. Recent blocks are
    # already listed on `/stats.json` under `blocks.recent`.
    raw_blocks = None

    adapted = adapt_ratum_prime_stats(
        raw_stats,
        raw_blocks=raw_blocks,
        miner_address=miner_address,
        allow_legacy_xbt=allow_legacy_xbt,
        range_window=range_window,
    )
    hosted_url = os.getenv("RATUM_PRIME_HOSTED_STATS_URL", "").strip()
    if merge_hosted and hosted_url:
        try:
            hosted = fetch_ratum_prime_stats(
                hosted_url,
                miner_address=miner_address,
                timeout=timeout,
                allow_legacy_xbt=allow_legacy_xbt,
                merge_hosted=False,
                range_window=range_window,
            )
            adapted = merge_path_stats(adapted, hosted, miner_address=miner_address, range_window=range_window)
        except (OSError, ValueError, json.JSONDecodeError):
            adapted["pool"]["hosted_stats_available"] = False
    return adapted


def merge_path_stats(
    datum: dict[str, Any],
    hosted: dict[str, Any],
    *,
    miner_address: str | None = None,
    range_window: str = "1h",
) -> dict[str, Any]:
    """Combine public DATUM and hosted-Stratum ratum-prime snapshots."""
    range_key = normalize_range(range_window)
    merged = dict(datum)
    pool = dict(datum.get("pool") or {})
    hosted_pool = hosted.get("pool") or {}
    pool["total_hashrate_hs"] = round(
        float(pool.get("total_hashrate_hs") or 0) + float(hosted_pool.get("total_hashrate_hs") or 0),
        2,
    )
    pool["total_hashrate_ths"] = round(pool["total_hashrate_hs"] / 1e12, 6)
    pool["valid_shares_10m"] = int(pool.get("valid_shares_10m") or 0) + int(
        hosted_pool.get("valid_shares_10m") or 0
    )
    pool["invalid_shares_10m"] = int(pool.get("invalid_shares_10m") or 0) + int(
        hosted_pool.get("invalid_shares_10m") or 0
    )
    workers = list(datum.get("workers") or []) + list(hosted.get("workers") or [])
    pool["active_workers"] = len(workers)
    blocks = list(datum.get("blocks") or []) + list(hosted.get("blocks") or [])
    blocks.sort(key=lambda b: int(b.get("height") or 0), reverse=True)
    pool["blocks_mined"] = len(blocks)
    pool["hosted_stats_available"] = True
    pool["hosted_stratum_fee_percent"] = fee_report()["hosted_stratum_fee_percent"]
    merged["pool"] = pool
    merged["workers"] = workers
    merged["blocks"] = blocks
    merged["source"] = "ratum-prime+hosted"
    if miner_address:
        now_ts = float(merged.get("timestamp") or time.time())
        miner_summary = build_miner_summary(
            workers=workers,
            blocks=blocks,
            pool=pool,
            now_ts=now_ts,
        )
        merged["miner_summary"] = miner_summary
        merged["hashrate_series"] = build_hashrate_series(
            now_ts=now_ts,
            range_window=range_key,
            fallback_ths=miner_summary["hashrate_ths_5m"],
            blocks=blocks,
        )
    return merged
