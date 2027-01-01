#!/usr/bin/env python3
"""Local E2E Mock Harness for Arc Mining Pool (XBT Blake2b-256 DATUM).

Spins up lightweight local TCP/HTTP servers used by `verify-flow.sh --mode mock`:
  1. Mock XBT Knots 29.4.3+ Blake2b-256 JSON-RPC server (getblockchaininfo, getblocktemplate)
  2. Mock DATUM Pool TCP server (MOTD, datum-blake2b/1.0 handshake, HMAC-Blake2b auth, share/block ingestion)
  3. Mock DATUM Client Gateway TCP server (datum.subscribe, datum.authorize, datum.submit_share -> forwards to DATUM pool)
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import signal
import socket
import socketserver
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "pool-server"))

from fee_policy import fee_report
from xbt_pow import (
    BLOCK_MAX_WEIGHT,
    COINBASE_MATURITY_BLOCKS,
    KNOTS_MIN_VERSION,
    POW_ALGORITHM,
    blake2b_header_hash_hex,
    compute_coinbase_splits,
)

MOCK_TIP_HEIGHT = 980_000
MOCK_REWARD_SATS = 312_850_000  # 3.1285 XBT
POOL_SECRET = b"arc-mock-datum-signing-key-blake2b"
MINER_ADDR = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4"
POOL_TREASURY_ADDR = "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0"
CHARITY_ADDR = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"
INGEST_TOKEN = os.getenv("ARC_POOL_INGEST_TOKEN", "").strip()


def post_json(url: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not INGEST_TOKEN:
        raise RuntimeError("ARC_POOL_INGEST_TOKEN is required for mock ingestion")
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {INGEST_TOKEN}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read().decode("utf-8"))


class MockKnotsRPCHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8"))
        method = body.get("method")
        req_id = body.get("id", 1)

        if method == "getblockchaininfo":
            result: Any = {
                "chain": "xbt-mainnet",
                "blocks": MOCK_TIP_HEIGHT,
                "headers": MOCK_TIP_HEIGHT,
                "verificationprogress": 1.0,
                "initialblockdownload": False,
                "pow_algorithm": POW_ALGORITHM,
                "template_protocol": "datum",
                "knots_version": KNOTS_MIN_VERSION,
                "blockmaxweight": BLOCK_MAX_WEIGHT,
                "coinbase_maturity_blocks": COINBASE_MATURITY_BLOCKS,
            }
        elif method == "getblocktemplate":
            fee = fee_report()
            splits = compute_coinbase_splits(
                total_reward_sats=MOCK_REWARD_SATS,
                miner_address=MINER_ADDR,
                pool_treasury_address=POOL_TREASURY_ADDR,
                charity_address=CHARITY_ADDR,
                pool_fee_percent=fee["datum_fee_percent"],
                charity_split_percent=fee["charity_split_percent"],
            )
            sample_header = bytes.fromhex("00" * 80)
            result = {
                "height": MOCK_TIP_HEIGHT + 1,
                "pow_algorithm": POW_ALGORITHM,
                "template_protocol": "datum",
                "weightlimit": BLOCK_MAX_WEIGHT,
                "coinbasevalue": MOCK_REWARD_SATS,
                "fee_bps": fee["datum_fee_bps"],
                "fee_schedule": fee["fee_schedule"],
                "blake2b_header_hash": blake2b_header_hash_hex(sample_header),
                "coinbase_outputs": [
                    {
                        "role": out.role,
                        "address": out.address,
                        "satoshis": out.satoshis,
                        "percent": out.percent,
                    }
                    for out in splits
                ],
            }
        else:
            result = {"error": f"Unknown RPC method: {method}"}

        response = json.dumps({"result": result, "error": None, "id": req_id}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(response)))
        self.end_headers()
        self.wfile.write(response)


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def make_datum_handler(db_api_url: str) -> type[socketserver.StreamRequestHandler]:
    class MockDatumPoolHandler(socketserver.StreamRequestHandler):
        def handle(self) -> None:
            for raw_line in self.rfile:
                line = raw_line.decode("utf-8").strip()
                if not line:
                    continue
                msg = json.loads(line)
                action = msg.get("action")
                if action == "handshake":
                    nonce = msg.get("nonce", "0")
                    sig = hmac.new(POOL_SECRET, nonce.encode("utf-8"), hashlib.blake2b).hexdigest()
                    reply = {
                        "status": "ok",
                        "motd": "Arc Mining Pool (XBT Blake2b-256 DATUM) - Sovereign Block Construction",
                        "protocol_version": "datum-blake2b/1.0",
                        "pow_algorithm": POW_ALGORITHM,
                        "signature": sig,
                    }
                elif action == "submit_share":
                    share_payload = {
                        "miner_address": msg["miner_address"],
                        "worker_name": msg["worker_name"],
                        "difficulty": float(msg["difficulty"]),
                        "is_valid": True,
                    }
                    logged = post_json(f"{db_api_url}/api/shares", share_payload)
                    reply = {"status": "accepted", "share": logged}
                elif action == "submit_block":
                    block_payload = {
                        "height": int(msg["height"]),
                        "hash": msg["hash"],
                        "miner_address": msg["miner_address"],
                        "reward": float(msg["reward"]),
                        "current_tip_height": int(msg["height"]),
                    }
                    logged = post_json(f"{db_api_url}/api/blocks", block_payload)
                    reply = {"status": "block_accepted", "block": logged}
                else:
                    reply = {"status": "error", "detail": f"Unsupported action: {action}"}
                self.wfile.write((json.dumps(reply) + "\n").encode("utf-8"))
                self.wfile.flush()

    return MockDatumPoolHandler


def make_datum_gateway_handler(datum_host: str, datum_port: int) -> type[socketserver.StreamRequestHandler]:
    class MockDatumGatewayHandler(socketserver.StreamRequestHandler):
        def handle(self) -> None:
            authorized_addr = MINER_ADDR
            authorized_worker = "mock-asic"
            for raw_line in self.rfile:
                line = raw_line.decode("utf-8").strip()
                if not line:
                    continue
                msg = json.loads(line)
                req_id = msg.get("id", 1)
                method = msg.get("method")
                params = msg.get("params", [])

                if method == "datum.subscribe":
                    resp = {"id": req_id, "result": {"session_id": "datum-sub-1", "protocol": "datum-blake2b/1.0"}, "error": None}
                elif method == "datum.authorize":
                    full_user = params[0] if params else f"{MINER_ADDR}.mock-asic"
                    if "." in full_user:
                        authorized_addr, authorized_worker = full_user.split(".", 1)
                    else:
                        authorized_addr = full_user
                    resp = {"id": req_id, "result": True, "error": None}
                elif method == "datum.submit_share":
                    difficulty = float(params[4]) if len(params) >= 5 else 8192.0
                    header_hex = params[3] if len(params) >= 4 else ("00" * 80)
                    header_hash = blake2b_header_hash_hex(bytes.fromhex(header_hex))
                    with socket.create_connection((datum_host, datum_port), timeout=5) as sock:
                        forward = {
                            "action": "submit_share",
                            "miner_address": authorized_addr,
                            "worker_name": authorized_worker,
                            "difficulty": difficulty,
                            "blake2b_hash": header_hash,
                        }
                        sock.sendall((json.dumps(forward) + "\n").encode("utf-8"))
                        datum_reply = json.loads(sock.recv(4096).decode("utf-8").strip())
                    resp = {
                        "id": req_id,
                        "result": datum_reply.get("status") == "accepted",
                        "blake2b_hash": header_hash,
                        "error": None,
                    }
                else:
                    resp = {"id": req_id, "result": None, "error": f"Unknown method {method}"}

                self.wfile.write((json.dumps(resp) + "\n").encode("utf-8"))
                self.wfile.flush()

    return MockDatumGatewayHandler


class ReusableHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True


def main() -> None:
    parser = argparse.ArgumentParser(description="Arc Mining Pool Local E2E Mock Harness (XBT Blake2b-256 DATUM)")
    parser.add_argument("--rpc-port", type=int, default=18332)
    parser.add_argument("--datum-port", type=int, default=23335)
    parser.add_argument("--gateway-port", type=int, default=23334)
    parser.add_argument("--db-api-url", default="http://127.0.0.1:18080")
    args = parser.parse_args()

    rpc_server = ReusableHTTPServer(("127.0.0.1", args.rpc_port), MockKnotsRPCHandler)
    datum_server = ThreadedTCPServer(("127.0.0.1", args.datum_port), make_datum_handler(args.db_api_url))
    gateway_server = ThreadedTCPServer(
        ("127.0.0.1", args.gateway_port),
        make_datum_gateway_handler("127.0.0.1", args.datum_port),
    )

    threads = [
        threading.Thread(target=rpc_server.serve_forever, daemon=True),
        threading.Thread(target=datum_server.serve_forever, daemon=True),
        threading.Thread(target=gateway_server.serve_forever, daemon=True),
    ]
    for t in threads:
        t.start()

    print(
        json.dumps(
            {
                "status": "ready",
                "rpc": f"http://127.0.0.1:{args.rpc_port}",
                "datum_pool": f"datum+tcp://127.0.0.1:{args.datum_port}",
                "datum_gateway": f"datum+tcp://127.0.0.1:{args.gateway_port}",
                "db_api": args.db_api_url,
            }
        ),
        flush=True,
    )

    stop_event = threading.Event()

    def handle_signal(_signum: int, _frame: Any) -> None:
        stop_event.set()

    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)

    while not stop_event.is_set():
        time.sleep(0.2)

    rpc_server.shutdown()
    datum_server.shutdown()
    gateway_server.shutdown()


if __name__ == "__main__":
    main()
