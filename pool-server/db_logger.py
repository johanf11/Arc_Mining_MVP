#!/usr/bin/env python3
"""Arc Mining Pool — High-Throughput SQLite Event Ingestion & REST API Exporter.

Tracks Blake2b-256 DATUM share submissions, mined XBT blocks with ~180-day
(25,920-block) coinbase maturity periods under XBT Knots 29.4.3+,
and 10-minute trailing worker hashrates.

Designed for deployment on AWS (EC2/ECS/App Runner) and consumption by
a Vercel or AWS CloudFront/Amplify web dashboard via GET /api/stats.
"""

from __future__ import annotations

import argparse
import os
import sqlite3
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fee_policy import fee_report
from miner_metrics import (
    RANGE_CONFIG,
    build_hashrate_series,
    build_miner_summary,
    enrich_blocks,
    normalize_range,
)
from pydantic import BaseModel, Field, field_validator
from ratum_adapter import fetch_ratum_prime_stats
from xbt_pow import (
    BLOCK_MAX_WEIGHT,
    COINBASE_MATURITY_ACTIVATION_HEIGHT,
    COINBASE_MATURITY_BLOCKS,
    KNOTS_MIN_VERSION,
    POW_ALGORITHM,
    estimate_maturity_days,
    validate_xbt_address,
)

TRAILING_WINDOW_SECONDS = int(os.getenv("ARC_POOL_HASHRATE_WINDOW_SEC", "600"))
DIFF1_HASHES = float(2**32)


def _allow_legacy_xbt() -> bool:
    return os.getenv("ALLOW_LEGACY_XBT_PREFIX", "").strip().lower() == "true"


class ShareEvent(BaseModel):
    miner_address: str = Field(..., description="Miner public mainnet address (bc1q, bc1p, 1..., 3...)")
    worker_name: str = Field(..., min_length=1, max_length=128)
    difficulty: float = Field(..., gt=0)
    is_valid: bool = Field(default=True)
    timestamp: float | None = Field(default=None)

    @field_validator("miner_address")
    @classmethod
    def check_xbt_address(cls, value: str) -> str:
        if not validate_xbt_address(value, allow_legacy_xbt=_allow_legacy_xbt()):
            raise ValueError("miner_address must be a valid Bitcoin/XBT mainnet address (bc1q, bc1p, 1..., 3...)")
        return value.strip()


class BlockEvent(BaseModel):
    height: int = Field(..., ge=0)
    hash: str = Field(..., min_length=64, max_length=64)
    miner_address: str = Field(..., description="Winning miner public mainnet address (bc1q, bc1p, 1..., 3...)")
    reward: float = Field(..., gt=0, description="Block reward in XBT")
    timestamp: float | None = Field(default=None)
    current_tip_height: int | None = Field(default=None, ge=0)

    @field_validator("miner_address")
    @classmethod
    def check_xbt_address(cls, value: str) -> str:
        if not validate_xbt_address(value, allow_legacy_xbt=_allow_legacy_xbt()):
            raise ValueError("miner_address must be a valid Bitcoin/XBT mainnet address (bc1q, bc1p, 1..., 3...)")
        return value.strip()

    @field_validator("hash")
    @classmethod
    def check_hex_hash(cls, value: str) -> str:
        clean = value.strip().lower()
        int(clean, 16)
        return clean


class TipUpdateEvent(BaseModel):
    tip_height: int = Field(..., ge=0)


class PoolDatabase:
    """Thread-safe SQLite WAL repository for pool shares, blocks, and worker stats."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._write_lock = threading.Lock()
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._write_lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS shares (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    miner_address TEXT NOT NULL,
                    worker_name TEXT NOT NULL,
                    difficulty REAL NOT NULL,
                    timestamp REAL NOT NULL,
                    is_valid INTEGER NOT NULL CHECK (is_valid IN (0, 1))
                );
                CREATE INDEX IF NOT EXISTS idx_shares_ts ON shares (timestamp DESC);
                CREATE INDEX IF NOT EXISTS idx_shares_worker_ts
                    ON shares (miner_address, worker_name, timestamp DESC);

                CREATE TABLE IF NOT EXISTS blocks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    height INTEGER NOT NULL UNIQUE,
                    hash TEXT NOT NULL UNIQUE,
                    miner_address TEXT NOT NULL,
                    reward REAL NOT NULL,
                    maturity_block_height INTEGER NOT NULL,
                    matured_status INTEGER NOT NULL CHECK (matured_status IN (0, 1)),
                    timestamp REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_blocks_height ON blocks (height DESC);

                CREATE TABLE IF NOT EXISTS worker_stats (
                    miner_address TEXT NOT NULL,
                    worker_name TEXT NOT NULL,
                    hashrate_hs REAL NOT NULL DEFAULT 0.0,
                    valid_shares_10m INTEGER NOT NULL DEFAULT 0,
                    invalid_shares_10m INTEGER NOT NULL DEFAULT 0,
                    last_share_ts REAL NOT NULL,
                    updated_at REAL NOT NULL,
                    PRIMARY KEY (miner_address, worker_name)
                );

                CREATE TABLE IF NOT EXISTS pool_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )

    def _recompute_worker_stat(
        self, conn: sqlite3.Connection, miner_address: str, worker_name: str, now_ts: float
    ) -> dict[str, Any]:
        window_start = now_ts - TRAILING_WINDOW_SECONDS
        row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN is_valid = 1 THEN difficulty ELSE 0.0 END), 0.0) AS diff_sum,
                COALESCE(SUM(CASE WHEN is_valid = 1 THEN 1 ELSE 0 END), 0) AS valid_cnt,
                COALESCE(SUM(CASE WHEN is_valid = 0 THEN 1 ELSE 0 END), 0) AS invalid_cnt,
                MAX(timestamp) AS last_ts
            FROM shares
            WHERE miner_address = ? AND worker_name = ? AND timestamp >= ?
            """,
            (miner_address, worker_name, window_start),
        ).fetchone()

        diff_sum = float(row["diff_sum"])
        hashrate_hs = (diff_sum * DIFF1_HASHES) / float(TRAILING_WINDOW_SECONDS)
        last_ts = float(row["last_ts"]) if row["last_ts"] is not None else now_ts

        conn.execute(
            """
            INSERT INTO worker_stats (
                miner_address, worker_name, hashrate_hs,
                valid_shares_10m, invalid_shares_10m, last_share_ts, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(miner_address, worker_name) DO UPDATE SET
                hashrate_hs = excluded.hashrate_hs,
                valid_shares_10m = excluded.valid_shares_10m,
                invalid_shares_10m = excluded.invalid_shares_10m,
                last_share_ts = excluded.last_share_ts,
                updated_at = excluded.updated_at
            """,
            (
                miner_address,
                worker_name,
                hashrate_hs,
                int(row["valid_cnt"]),
                int(row["invalid_cnt"]),
                last_ts,
                now_ts,
            ),
        )
        return {
            "miner_address": miner_address,
            "worker_name": worker_name,
            "hashrate_hs": hashrate_hs,
            "valid_shares_10m": int(row["valid_cnt"]),
            "invalid_shares_10m": int(row["invalid_cnt"]),
        }

    def record_share(self, event: ShareEvent) -> dict[str, Any]:
        now_ts = event.timestamp if event.timestamp is not None else time.time()
        with self._write_lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO shares (miner_address, worker_name, difficulty, timestamp, is_valid)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    event.miner_address,
                    event.worker_name,
                    float(event.difficulty),
                    float(now_ts),
                    1 if event.is_valid else 0,
                ),
            )
            worker_summary = self._recompute_worker_stat(
                conn, event.miner_address, event.worker_name, now_ts
            )
            return {
                "share_id": cur.lastrowid,
                "timestamp": now_ts,
                "is_valid": event.is_valid,
                "worker": worker_summary,
            }

    def record_block(self, event: BlockEvent) -> dict[str, Any]:
        now_ts = event.timestamp if event.timestamp is not None else time.time()
        maturity_height = event.height + COINBASE_MATURITY_BLOCKS
        with self._write_lock, self._connect() as conn:
            tip = event.current_tip_height
            if tip is None:
                meta = conn.execute(
                    "SELECT value FROM pool_meta WHERE key = 'current_tip_height'"
                ).fetchone()
                tip = max(int(meta["value"]), event.height) if meta else event.height
            else:
                tip = max(tip, event.height)

            conn.execute(
                """
                INSERT INTO pool_meta (key, value) VALUES ('current_tip_height', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (str(tip),),
            )
            matured = 1 if tip >= maturity_height else 0
            cur = conn.execute(
                """
                INSERT INTO blocks (
                    height, hash, miner_address, reward,
                    maturity_block_height, matured_status, timestamp
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    event.height,
                    event.hash,
                    event.miner_address,
                    float(event.reward),
                    maturity_height,
                    matured,
                    float(now_ts),
                ),
            )
            conn.execute(
                "UPDATE blocks SET matured_status = 1 WHERE maturity_block_height <= ?",
                (tip,),
            )
            blocks_remaining = max(0, maturity_height - tip)
            return {
                "block_id": cur.lastrowid,
                "height": event.height,
                "hash": event.hash,
                "miner_address": event.miner_address,
                "reward": float(event.reward),
                "maturity_block_height": maturity_height,
                "matured_status": bool(matured),
                "blocks_until_mature": blocks_remaining,
                "estimated_days_until_mature": estimate_maturity_days(blocks_remaining),
                "timestamp": now_ts,
            }

    def update_tip_height(self, tip_height: int) -> dict[str, Any]:
        with self._write_lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO pool_meta (key, value) VALUES ('current_tip_height', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (str(tip_height),),
            )
            cur = conn.execute(
                "UPDATE blocks SET matured_status = 1 WHERE maturity_block_height <= ? AND matured_status = 0",
                (tip_height,),
            )
            return {
                "current_tip_height": tip_height,
                "newly_matured_blocks": cur.rowcount,
            }

    def get_stats(self, miner_address: str | None = None, range_window: str = "1h") -> dict[str, Any]:
        range_key = normalize_range(range_window)
        now_ts = time.time()
        window_start = now_ts - TRAILING_WINDOW_SECONDS
        with self._connect() as conn:
            meta = conn.execute(
                "SELECT value FROM pool_meta WHERE key = 'current_tip_height'"
            ).fetchone()
            tip_height = int(meta["value"]) if meta else 0

            # Always compute pool-wide totals so window_share_pct is accurate when filtered
            pool_totals = conn.execute(
                """
                SELECT
                    COALESCE(SUM(CASE WHEN is_valid = 1 THEN difficulty ELSE 0.0 END), 0.0) AS diff_sum
                FROM shares
                WHERE timestamp >= ?
                """,
                (window_start,),
            ).fetchone()
            pool_total_hs = (float(pool_totals["diff_sum"]) * DIFF1_HASHES) / float(TRAILING_WINDOW_SECONDS)

            # Live 10-minute trailing worker aggregation directly from shares
            if miner_address:
                worker_rows = conn.execute(
                    """
                    SELECT
                        miner_address,
                        worker_name,
                        COALESCE(SUM(CASE WHEN is_valid = 1 THEN difficulty ELSE 0.0 END), 0.0) AS diff_sum,
                        COALESCE(SUM(CASE WHEN is_valid = 1 THEN 1 ELSE 0 END), 0) AS valid_shares,
                        COALESCE(SUM(CASE WHEN is_valid = 0 THEN 1 ELSE 0 END), 0) AS invalid_shares,
                        MAX(timestamp) AS last_share_ts
                    FROM shares
                    WHERE timestamp >= ? AND miner_address = ?
                    GROUP BY miner_address, worker_name
                    ORDER BY diff_sum DESC
                    """,
                    (window_start, miner_address),
                ).fetchall()
            else:
                worker_rows = conn.execute(
                    """
                    SELECT
                        miner_address,
                        worker_name,
                        COALESCE(SUM(CASE WHEN is_valid = 1 THEN difficulty ELSE 0.0 END), 0.0) AS diff_sum,
                        COALESCE(SUM(CASE WHEN is_valid = 1 THEN 1 ELSE 0 END), 0) AS valid_shares,
                        COALESCE(SUM(CASE WHEN is_valid = 0 THEN 1 ELSE 0 END), 0) AS invalid_shares,
                        MAX(timestamp) AS last_share_ts
                    FROM shares
                    WHERE timestamp >= ?
                    GROUP BY miner_address, worker_name
                    ORDER BY diff_sum DESC
                    """,
                    (window_start,),
                ).fetchall()

            workers = []
            total_hashrate_hs = 0.0
            total_valid_10m = 0
            total_invalid_10m = 0
            for row in worker_rows:
                hs = (float(row["diff_sum"]) * DIFF1_HASHES) / float(TRAILING_WINDOW_SECONDS)
                total_hashrate_hs += hs
                total_valid_10m += int(row["valid_shares"])
                total_invalid_10m += int(row["invalid_shares"])
                workers.append(
                    {
                        "miner_address": row["miner_address"],
                        "worker_name": row["worker_name"],
                        "hashrate_hs": round(hs, 2),
                        "hashrate_ths": round(hs / 1e12, 6),
                        "valid_shares_10m": int(row["valid_shares"]),
                        "invalid_shares_10m": int(row["invalid_shares"]),
                        "last_share_ts": float(row["last_share_ts"]),
                    }
                )

            if miner_address:
                block_rows = conn.execute(
                    """
                    SELECT height, hash, miner_address, reward,
                           maturity_block_height, matured_status, timestamp
                    FROM blocks
                    WHERE miner_address = ?
                    ORDER BY height DESC
                    LIMIT 50
                    """,
                    (miner_address,),
                ).fetchall()
            else:
                block_rows = conn.execute(
                    """
                    SELECT height, hash, miner_address, reward,
                           maturity_block_height, matured_status, timestamp
                    FROM blocks
                    ORDER BY height DESC
                    LIMIT 50
                    """
                ).fetchall()

            blocks = []
            for row in block_rows:
                effective_tip = max(tip_height, int(row["height"]))
                remaining = max(0, int(row["maturity_block_height"]) - effective_tip)
                matured = bool(row["matured_status"]) or remaining == 0
                progress_pct = round(
                    min(
                        100.0,
                        ((COINBASE_MATURITY_BLOCKS - remaining) / COINBASE_MATURITY_BLOCKS) * 100.0,
                    ),
                    2,
                )
                blocks.append(
                    {
                        "height": int(row["height"]),
                        "hash": row["hash"],
                        "miner_address": row["miner_address"],
                        "reward_xbt": float(row["reward"]),
                        "miner_payout_xbt": float(row["reward"]),
                        "confirmations": max(0, effective_tip - int(row["height"])),
                        "maturity_block_height": int(row["maturity_block_height"]),
                        "matured_status": matured,
                        "blocks_until_mature": remaining,
                        "estimated_days_until_mature": estimate_maturity_days(remaining),
                        "maturity_progress_percent": progress_pct,
                        "timestamp": float(row["timestamp"]),
                    }
                )
            blocks = enrich_blocks(blocks, tip_height)

            pool_payload = {
                "total_hashrate_hs": round(pool_total_hs if miner_address else total_hashrate_hs, 2),
                "total_hashrate_ths": round((pool_total_hs if miner_address else total_hashrate_hs) / 1e12, 6),
                "active_workers": len(workers),
                "valid_shares_10m": total_valid_10m,
                "invalid_shares_10m": total_invalid_10m,
                "blocks_mined": len(blocks),
                "trailing_window_seconds": TRAILING_WINDOW_SECONDS,
                "datum_endpoint": f"{os.getenv('ARC_POOL_DATUM_HOST', 'datum.arcxbt.com')}:{os.getenv('ARC_POOL_DATUM_PORT', '23335')}",
                **fee_report(),
            }

            miner_summary = None
            hashrate_series: list[dict[str, Any]] = []
            if miner_address:
                def _miner_ths_over(seconds: int) -> float:
                    row_hs = conn.execute(
                        """
                        SELECT COALESCE(SUM(CASE WHEN is_valid = 1 THEN difficulty ELSE 0.0 END), 0.0) AS diff_sum
                        FROM shares
                        WHERE miner_address = ? AND timestamp >= ?
                        """,
                        (miner_address, now_ts - seconds),
                    ).fetchone()
                    return ((float(row_hs["diff_sum"]) * DIFF1_HASHES) / float(seconds)) / 1e12

                range_sec, bucket_sec = RANGE_CONFIG[range_key]
                bucket_rows = conn.execute(
                    """
                    SELECT
                        CAST(timestamp / ? AS INTEGER) * ? AS bucket_ts,
                        COALESCE(SUM(CASE WHEN is_valid = 1 THEN difficulty ELSE 0.0 END), 0.0) AS diff_sum
                    FROM shares
                    WHERE miner_address = ? AND timestamp >= ?
                    GROUP BY bucket_ts
                    """,
                    (bucket_sec, bucket_sec, miner_address, now_ts - range_sec),
                ).fetchall()
                bucket_avgs = {
                    int(r["bucket_ts"]): ((float(r["diff_sum"]) * DIFF1_HASHES) / float(bucket_sec)) / 1e12
                    for r in bucket_rows
                }
                miner_summary = build_miner_summary(
                    workers=workers,
                    blocks=blocks,
                    pool=pool_payload,
                    now_ts=now_ts,
                    hashrate_ths_5m=_miner_ths_over(300),
                    hashrate_ths_15m=_miner_ths_over(900),
                    hashrate_ths_24h=_miner_ths_over(86400),
                )
                hashrate_series = build_hashrate_series(
                    now_ts=now_ts,
                    range_window=range_key,
                    bucket_averages=bucket_avgs,
                    blocks=blocks,
                )

            return {
                "status": "ok",
                "mode": "live",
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


def create_app(db_path: str | Path | None = None) -> FastAPI:
    resolved_db = Path(
        db_path
        or os.getenv("ARC_POOL_DB_PATH")
        or Path(__file__).resolve().parent / "data" / "pool_metrics.db"
    )
    db = PoolDatabase(resolved_db)
    ingest_token = os.getenv("ARC_POOL_INGEST_TOKEN", "").strip()

    app = FastAPI(
        title="Arc Mining Pool Telemetry & Maturity API",
        version="1.0.0",
        description="XBT (Blake2b-256) DATUM pool telemetry, share accounting, and 25,920-block (~180-day) coinbase maturity tracker.",
    )

    cors_raw = os.getenv(
        "ARC_POOL_CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080",
    )
    cors_origins = [o.strip() for o in cors_raw.split(",") if o.strip()]
    if "*" in cors_origins:
        raise ValueError(
            "ARC_POOL_CORS_ORIGINS must list exact frontend origins; wildcard '*' is not allowed"
        )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    def verify_ingest_auth(authorization: str | None = Header(default=None)) -> None:
        if not ingest_token:
            raise HTTPException(
                status_code=503,
                detail="Ingest authentication is not configured; refusing write request",
            )
        if not authorization or authorization != f"Bearer {ingest_token}":
            raise HTTPException(status_code=401, detail="Invalid or missing ingest bearer token")

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {
            "status": "healthy",
            "db_path": str(resolved_db),
            "pow_algorithm": POW_ALGORITHM,
            "coinbase_maturity_blocks": COINBASE_MATURITY_BLOCKS,
        }

    @app.get("/api/stats")
    def stats(
        miner: str | None = Query(
            default=None,
            description="Optional Bitcoin/XBT mainnet address filter (bc1q, bc1p, 1..., 3...)",
        ),
        range_param: str = Query(
            default="1h",
            alias="range",
            description="Time-series window: 1h, 6h, or 24h",
        ),
    ) -> dict[str, Any]:
        allow_legacy = _allow_legacy_xbt()
        if miner and not validate_xbt_address(miner, allow_legacy_xbt=allow_legacy):
            raise HTTPException(
                status_code=400,
                detail="Invalid Bitcoin/XBT mainnet address filter (expected bc1q, bc1p, 1..., or 3...)",
            )
        try:
            range_key = normalize_range(range_param)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        ratum_url = os.getenv("RATUM_PRIME_STATS_URL", "").strip()
        if ratum_url:
            try:
                return fetch_ratum_prime_stats(
                    ratum_url,
                    miner_address=miner,
                    allow_legacy_xbt=allow_legacy,
                    range_window=range_key,
                )
            except Exception as exc:
                raise HTTPException(
                    status_code=502,
                    detail=f"Failed to query ratum-prime /stats.json: {exc}",
                ) from exc
        return db.get_stats(miner_address=miner, range_window=range_key)

    @app.post("/api/shares", status_code=201, dependencies=[Depends(verify_ingest_auth)])
    def ingest_share(event: ShareEvent) -> dict[str, Any]:
        return db.record_share(event)

    @app.post("/api/blocks", status_code=201, dependencies=[Depends(verify_ingest_auth)])
    def ingest_block(event: BlockEvent) -> dict[str, Any]:
        try:
            return db.record_block(event)
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=409, detail=f"Block already recorded: {exc}") from exc

    @app.post("/api/tip", dependencies=[Depends(verify_ingest_auth)])
    def update_tip(event: TipUpdateEvent) -> dict[str, Any]:
        return db.update_tip_height(event.tip_height)

    app.state.db = db
    return app


app = create_app()


def main() -> None:
    import uvicorn

    parser = argparse.ArgumentParser(description="Arc Mining Pool SQLite Logger & Stats API")
    parser.add_argument("--host", default=os.getenv("ARC_POOL_API_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("ARC_POOL_API_PORT", "8080")))
    parser.add_argument("--db-path", default=os.getenv("ARC_POOL_DB_PATH", ""))
    args = parser.parse_args()

    target_app = create_app(args.db_path) if args.db_path else app
    uvicorn.run(target_app, host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()
