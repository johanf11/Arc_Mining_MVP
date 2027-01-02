"""Unit and live HTTP integration tests for Arc Mining Pool (XBT Blake2b-256 DATUM).

Runs via `python3 -m unittest -v e2e-test/test_suite.py`.
"""

from __future__ import annotations

import hashlib
import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Self
from unittest.mock import patch

import uvicorn

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "pool-server"))

from db_logger import create_app
from fee_policy import fee_report
from ratum_adapter import adapt_ratum_prime_stats
from xbt_pow import (
    COINBASE_MATURITY_BLOCKS,
    blake2b_header_hash_hex,
    compute_coinbase_splits,
    compute_maturity_height,
    estimate_maturity_days,
    validate_xbt_address,
)

VALID_MINER = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"
VALID_TAPROOT = "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0"
VALID_POOL = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"
VALID_CHARITY = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy"
LEGACY_XBT_MOCK = "xbt1qarcx2t0m0ner0test0addr0000000000000000000"
TEST_INGEST_TOKEN = "test-ingest-token"
TEST_INGEST_HEADERS = {"Authorization": f"Bearer {TEST_INGEST_TOKEN}"}


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _http_json(
    url: str,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, Any]]:
    req_headers = {"Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode("utf-8"))


class _LiveAppServer:
    def __init__(self, app: Any) -> None:
        self.port = _free_port()
        self.base_url = f"http://127.0.0.1:{self.port}"
        config = uvicorn.Config(app, host="127.0.0.1", port=self.port, log_level="error")
        self.server = uvicorn.Server(config)
        self.thread = threading.Thread(target=self.server.run, daemon=True)

    def __enter__(self) -> Self:
        self.thread.start()
        for _ in range(50):
            try:
                status, _ = _http_json(f"{self.base_url}/api/health")
                if status == 200:
                    return self
            except (OSError, urllib.error.URLError):
                time.sleep(0.05)
        raise RuntimeError("Live Uvicorn test server failed to start")

    def __exit__(self, *_args: object) -> None:
        self.server.should_exit = True
        self.thread.join(timeout=5)


class TestXbtPowAndMaturity(unittest.TestCase):
    def test_blake2b_header_hash_matches_canonical_digest(self) -> None:
        header = bytes(range(80))
        b2_hex = blake2b_header_hash_hex(header)
        expected = hashlib.blake2b(header, digest_size=32).digest()[::-1].hex()
        self.assertEqual(len(b2_hex), 64)
        self.assertEqual(b2_hex, expected)

    def test_validate_mainnet_addresses_and_secret_rejection(self) -> None:
        self.assertTrue(validate_xbt_address(VALID_MINER))
        self.assertTrue(validate_xbt_address(VALID_TAPROOT))
        self.assertTrue(validate_xbt_address(VALID_POOL))
        self.assertTrue(validate_xbt_address(VALID_CHARITY))
        # Legacy xbt1 rejected by default, accepted only with explicit opt-in
        self.assertFalse(validate_xbt_address(LEGACY_XBT_MOCK))
        self.assertTrue(validate_xbt_address(LEGACY_XBT_MOCK, allow_legacy_xbt=True))
        # Bad checksums and secrets must fail
        self.assertFalse(validate_xbt_address("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5"))
        self.assertFalse(validate_xbt_address("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb"))
        self.assertFalse(validate_xbt_address("a" * 64))
        self.assertFalse(
            validate_xbt_address(
                "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"
            )
        )

    def test_coinbase_splits_exact_satoshi_conservation(self) -> None:
        reward = 312_850_001
        splits = compute_coinbase_splits(
            total_reward_sats=reward,
            miner_address=VALID_MINER,
            pool_treasury_address=VALID_POOL,
            charity_address=VALID_CHARITY,
            pool_fee_percent=0.5,
            charity_split_percent=0.5,
        )
        by_role = {s.role: s for s in splits}
        self.assertEqual(sum(s.satoshis for s in splits), reward)
        self.assertEqual(by_role["pool_fee"].satoshis, round(reward * 0.005))
        self.assertEqual(by_role["charity_dev"].satoshis, round(reward * 0.005))
        self.assertEqual(
            by_role["miner"].satoshis,
            reward - by_role["pool_fee"].satoshis - by_role["charity_dev"].satoshis,
        )

    def test_maturity_calculation_knots_29_4_3(self) -> None:
        height = 979_919
        self.assertEqual(compute_maturity_height(height), height + COINBASE_MATURITY_BLOCKS)
        self.assertEqual(COINBASE_MATURITY_BLOCKS, 25_920)
        self.assertEqual(estimate_maturity_days(25_920), 180.0)

    def test_ratum_prime_stats_adapter(self) -> None:
        raw_stats = {
            "tip_height": 980_250,
            "workers": [
                {
                    "username": f"{VALID_MINER}.m4-macbook~charity",
                    "hashrate_ths": 95.5,
                    "valid_shares_10m": 38,
                    "invalid_shares_10m": 1,
                }
            ],
        }
        raw_blocks = [
            {
                "height": 980_120,
                "hash": "0" * 63 + "b",
                "username": f"{VALID_MINER}.m4-macbook",
                "reward": 3.128,
            }
        ]
        adapted = adapt_ratum_prime_stats(raw_stats, raw_blocks=raw_blocks, miner_address=VALID_MINER)
        self.assertEqual(adapted["source"], "ratum-prime")
        self.assertEqual(adapted["network"]["pow_algorithm"], "blake2b-256")
        self.assertEqual(adapted["pool"]["active_workers"], 1)
        self.assertAlmostEqual(adapted["pool"]["total_hashrate_ths"], 95.5, places=2)
        self.assertEqual(adapted["workers"][0]["worker_name"], "m4-macbook")
        self.assertEqual(adapted["blocks"][0]["maturity_block_height"], 980_120 + 25_920)
        self.assertFalse(adapted["blocks"][0]["matured_status"])
        self.assertAlmostEqual(adapted["pool"]["datum_fee_percent"], 0.0)
        self.assertAlmostEqual(adapted["pool"]["hosted_stratum_fee_percent"], 1.0)
        self.assertAlmostEqual(adapted["pool"]["charity_split_percent"], 0.0)

    def test_ratum_prime_live_stats_schema(self) -> None:
        raw_stats = {
            "pool": {"fee_bps": 100, "pubkey": "ab" * 64, "datum_port": 23335},
            "network": {"tip_height": 980_250},
            "hashrate": {"pool_hs": 95.5e12},
            "window": {
                "miners": [
                    {
                        "identity": VALID_MINER,
                        "hashrate_hs": 95.5e12,
                    }
                ]
            },
            "blocks": {
                "found": 1,
                "recent": [
                    {
                        "height": 980_120,
                        "block_hash": "0" * 63 + "b",
                        "finder": VALID_MINER,
                        "found_at": 1_700_000_000,
                        "paid_to_split": 309_721_500,
                        "paid_to_pool": 3_128_500,
                    }
                ],
            },
        }
        adapted = adapt_ratum_prime_stats(raw_stats, miner_address=VALID_MINER)
        self.assertEqual(adapted["network"]["current_tip_height"], 980_250)
        self.assertEqual(adapted["pool"]["active_workers"], 1)
        self.assertAlmostEqual(adapted["pool"]["total_hashrate_ths"], 95.5, places=2)
        self.assertEqual(adapted["pool"]["fee_schedule"]["current_phase"], "launch_month")
        self.assertEqual(adapted["pool"]["fee_schedule"]["datum"]["upcoming_bps"], 100)
        self.assertEqual(adapted["pool"]["fee_schedule"]["hosted_stratum"]["upcoming_bps"], 150)
        self.assertEqual(adapted["blocks"][0]["hash"], "0" * 63 + "b")
        self.assertEqual(adapted["blocks"][0]["miner_address"], VALID_MINER)
        self.assertAlmostEqual(adapted["blocks"][0]["reward_xbt"], 3.1285, places=4)

    def test_fee_schedule_switches_after_launch_month(self) -> None:
        from datetime import UTC, datetime

        schedule = {
            "launch_date": "2027-01-01T00:00:00Z",
            "launch_month_days": 30,
            "phases": [
                {
                    "id": "launch_month",
                    "starts": "2027-01-01T00:00:00Z",
                    "datum_fee_bps": 0,
                    "hosted_stratum_fee_bps": 100,
                },
                {
                    "id": "standard",
                    "starts": "2027-01-31T00:00:00Z",
                    "datum_fee_bps": 100,
                    "hosted_stratum_fee_bps": 150,
                },
            ],
        }
        launch = fee_report(now=datetime(2027, 1, 15, tzinfo=UTC), schedule=schedule)
        self.assertEqual(launch["fee_schedule"]["current_phase"], "launch_month")
        self.assertEqual(launch["datum_fee_bps"], 0)
        self.assertEqual(launch["hosted_stratum_fee_bps"], 100)
        self.assertEqual(launch["fee_schedule"]["datum"]["upcoming_bps"], 100)
        later = fee_report(now=datetime(2027, 2, 1, tzinfo=UTC), schedule=schedule)
        self.assertEqual(later["fee_schedule"]["current_phase"], "standard")
        self.assertEqual(later["datum_fee_bps"], 100)
        self.assertEqual(later["hosted_stratum_fee_bps"], 150)
        self.assertIsNone(later["fee_schedule"]["upcoming_phase"])


class TestDbLoggerAPI(unittest.TestCase):
    def test_shares_blocks_and_maturity_lifecycle(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict(os.environ, {"ARC_POOL_INGEST_TOKEN": TEST_INGEST_TOKEN}):
                app = create_app(Path(tmp) / "test_pool.db")
            with _LiveAppServer(app) as srv:
                status, health = _http_json(f"{srv.base_url}/api/health")
                self.assertEqual(status, 200)
                self.assertEqual(health["coinbase_maturity_blocks"], 25_920)

                status, share = _http_json(
                    f"{srv.base_url}/api/shares",
                    method="POST",
                    headers=TEST_INGEST_HEADERS,
                    payload={
                        "miner_address": VALID_MINER,
                        "worker_name": "laptop-m4",
                        "difficulty": 32768,
                        "is_valid": True,
                    },
                )
                self.assertEqual(status, 201)
                self.assertEqual(share["worker"]["valid_shares_10m"], 1)

                block_height = 980_500
                status, blk = _http_json(
                    f"{srv.base_url}/api/blocks",
                    method="POST",
                    headers=TEST_INGEST_HEADERS,
                    payload={
                        "height": block_height,
                        "hash": "0" * 63 + "a",
                        "miner_address": VALID_MINER,
                        "reward": 3.125,
                        "current_tip_height": block_height,
                    },
                )
                self.assertEqual(status, 201)
                self.assertEqual(blk["maturity_block_height"], block_height + 25_920)
                self.assertFalse(blk["matured_status"])
                self.assertEqual(blk["estimated_days_until_mature"], 180.0)

                status, stats = _http_json(f"{srv.base_url}/api/stats")
                self.assertEqual(status, 200)
                self.assertEqual(stats["network"]["template_protocol"], "datum")
                self.assertEqual(stats["pool"]["active_workers"], 1)
                self.assertGreater(stats["pool"]["total_hashrate_hs"], 0)
                self.assertEqual(stats["blocks"][0]["maturity_block_height"], block_height + 25_920)

                status, tip = _http_json(
                    f"{srv.base_url}/api/tip",
                    method="POST",
                    headers=TEST_INGEST_HEADERS,
                    payload={"tip_height": block_height + 25_920},
                )
                self.assertEqual(status, 200)
                self.assertEqual(tip["newly_matured_blocks"], 1)

                _, matured = _http_json(f"{srv.base_url}/api/stats")
                self.assertTrue(matured["blocks"][0]["matured_status"])
                self.assertEqual(matured["blocks"][0]["blocks_until_mature"], 0)

    def test_ingest_token_enforcement(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict(os.environ, {"ARC_POOL_INGEST_TOKEN": "super-secret-ingest-token"}):
                app = create_app(Path(tmp) / "auth_pool.db")
            with _LiveAppServer(app) as srv:
                status, _ = _http_json(f"{srv.base_url}/api/stats")
                self.assertEqual(status, 200)

                unauth_status, _ = _http_json(
                    f"{srv.base_url}/api/shares",
                    method="POST",
                    payload={"miner_address": VALID_MINER, "worker_name": "rig1", "difficulty": 1024},
                )
                self.assertEqual(unauth_status, 401)

                auth_status, _ = _http_json(
                    f"{srv.base_url}/api/shares",
                    method="POST",
                    headers={"Authorization": "Bearer super-secret-ingest-token"},
                    payload={"miner_address": VALID_MINER, "worker_name": "rig1", "difficulty": 1024},
                )
                self.assertEqual(auth_status, 201)

    def test_ingest_endpoints_fail_closed_without_configured_token(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict(os.environ, {"ARC_POOL_INGEST_TOKEN": "   "}):
                app = create_app(Path(tmp) / "unconfigured_auth_pool.db")
            with _LiveAppServer(app) as srv:
                status, _ = _http_json(f"{srv.base_url}/api/stats")
                self.assertEqual(status, 200)

                post_status, body = _http_json(
                    f"{srv.base_url}/api/shares",
                    method="POST",
                    payload={"miner_address": VALID_MINER, "worker_name": "rig1", "difficulty": 1024},
                )
                self.assertEqual(post_status, 503)
                self.assertIn("not configured", body["detail"].lower())

    def test_cors_rejects_wildcard_origin(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict(os.environ, {"ARC_POOL_CORS_ORIGINS": "*"}):
                with self.assertRaisesRegex(ValueError, "wildcard"):
                    create_app(Path(tmp) / "wildcard_cors_pool.db")

    def test_consumer_metrics_phase2_summary_and_series(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict(os.environ, {"ARC_POOL_INGEST_TOKEN": "phase2-token"}):
                app = create_app(Path(tmp) / "phase2_pool.db")
            headers = {"Authorization": "Bearer phase2-token"}
            with _LiveAppServer(app) as srv:
                now = time.time()
                _http_json(
                    f"{srv.base_url}/api/shares",
                    method="POST",
                    headers=headers,
                    payload={
                        "miner_address": VALID_MINER,
                        "worker_name": "m4-macbook",
                        "difficulty": 50000.0,
                        "timestamp": now - 60,
                    },
                )
                _http_json(
                    f"{srv.base_url}/api/blocks",
                    method="POST",
                    headers=headers,
                    payload={
                        "height": 980120,
                        "hash": "0" * 64,
                        "miner_address": VALID_MINER,
                        "reward": 3.125,
                        "current_tip_height": 980250,
                        "timestamp": now - 60,
                    },
                )

                # Unfiltered: miner_summary is null, blocks still enriched
                status, pool_stats = _http_json(f"{srv.base_url}/api/stats")
                self.assertEqual(status, 200)
                self.assertIsNone(pool_stats["miner_summary"])
                self.assertEqual(pool_stats["blocks"][0]["confirmations"], 130)
                self.assertAlmostEqual(pool_stats["blocks"][0]["miner_payout_xbt"], 3.125)

                # Filtered with range=1h (12 buckets)
                status, miner_stats = _http_json(
                    f"{srv.base_url}/api/stats?miner={VALID_MINER}&range=1h"
                )
                self.assertEqual(status, 200)
                summary = miner_stats["miner_summary"]
                self.assertIsNotNone(summary)
                self.assertGreater(summary["hashrate_ths_5m"], 0)
                self.assertEqual(summary["blocks_helped_count"], 1)
                self.assertAlmostEqual(summary["maturing_xbt"], 3.125)
                self.assertAlmostEqual(summary["spendable_xbt"], 0.0)
                self.assertEqual(summary["next_unlock"]["block_height"], 980120)
                self.assertEqual(len(miner_stats["hashrate_series"]), 12)
                self.assertTrue(
                    any("block_win" in pt for pt in miner_stats["hashrate_series"])
                )

                # Filtered with range=24h (96 buckets) and invalid range -> 400
                status_24h, stats_24h = _http_json(
                    f"{srv.base_url}/api/stats?miner={VALID_MINER}&range=24h"
                )
                self.assertEqual(status_24h, 200)
                self.assertEqual(len(stats_24h["hashrate_series"]), 96)

                status_bad, _ = _http_json(f"{srv.base_url}/api/stats?range=7d")
                self.assertEqual(status_bad, 400)


if __name__ == "__main__":
    unittest.main()
