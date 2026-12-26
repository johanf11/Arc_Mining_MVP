"""Canonical XBT (Blake2b-256) PoW, coinbase split, and maturity primitives.

XBT enforces Blake2b-256 Proof-of-Work (replacing Bitcoin's double SHA-256)
and a ~180-day (25,920-block) coinbase maturity window starting at block
979,919 under Bitcoin Knots 29.4.3+.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

# Consensus parameters (Bitcoin Knots 29.4.3+ Blake2b fork)
POW_ALGORITHM = "blake2b-256"
KNOTS_MIN_VERSION = "29.4.3"
BLOCK_MAX_WEIGHT = 785_000
COINBASE_MATURITY_BLOCKS = 25_920
COINBASE_MATURITY_ACTIVATION_HEIGHT = 979_919
TARGET_BLOCK_INTERVAL_SECONDS = 600
SATOSHIS_PER_XBT = 100_000_000

# Bech32 (BIP-173 / BIP-350) pattern for XBT mainnet addresses (xbt1...)
XBT_BECH32_REGEX = re.compile(r"^xbt1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,59}$")


def validate_xbt_address(address: str) -> bool:
    """Validate an XBT Bech32 public receiving address (never accepts keys/seeds)."""
    if not isinstance(address, str):
        return False
    return bool(XBT_BECH32_REGEX.match(address.strip()))


def blake2b_256(data: bytes) -> bytes:
    """Compute a 32-byte unkeyed Blake2b-256 digest."""
    return hashlib.blake2b(data, digest_size=32).digest()


def blake2b_header_hash_hex(header_bytes: bytes) -> str:
    """Compute big-endian display hex of an 80-byte XBT block header using Blake2b-256.

    Upstream SHA-256 datum_gateway implementations evaluate SHA256d and fail
    with `high-hash` / `invalid-pow` on XBT. This helper uses native Blake2b-256.
    """
    if len(header_bytes) != 80:
        raise ValueError(f"Block header must be exactly 80 bytes, got {len(header_bytes)}")
    digest = blake2b_256(header_bytes)
    return digest[::-1].hex()


def difficulty_to_target(difficulty: float) -> int:
    """Convert pool share difficulty into a 256-bit integer target (diff-1 = 0x00000000ffff...)."""
    if difficulty <= 0:
        raise ValueError("Difficulty must be positive")
    diff1_target = 0x00000000FFFF0000000000000000000000000000000000000000000000000000
    return int(diff1_target / difficulty)


def hash_meets_difficulty(header_bytes: bytes, difficulty: float) -> bool:
    """Return True if the Blake2b-256 hash of `header_bytes` meets `difficulty`."""
    hash_int = int.from_bytes(blake2b_256(header_bytes), byteorder="little")
    return hash_int <= difficulty_to_target(difficulty)


def compute_maturity_height(block_height: int) -> int:
    """Return the block height at which coinbase outputs become spendable.

    Active from block 979,919 under Bitcoin Knots 29.4.3+: height + 25,920 (~180 days).
    """
    if block_height < 0:
        raise ValueError("block_height must be non-negative")
    return block_height + COINBASE_MATURITY_BLOCKS


def estimate_maturity_days(blocks_remaining: int) -> float:
    """Estimate remaining lockup days at the nominal 10-minute (600s) block interval."""
    if blocks_remaining <= 0:
        return 0.0
    return round((blocks_remaining * TARGET_BLOCK_INTERVAL_SECONDS) / 86_400.0, 2)


@dataclass(frozen=True)
class CoinbaseOutput:
    role: str
    address: str
    satoshis: int
    percent: float


def compute_coinbase_splits(
    total_reward_sats: int,
    miner_address: str,
    pool_treasury_address: str,
    charity_address: str,
    pool_fee_percent: float = 1.5,
    charity_split_percent: float = 0.5,
) -> list[CoinbaseOutput]:
    """Build non-custodial multi-output coinbase allocations (miner + pool fee + charity).

    Rounding remainder satoshis always go to the miner output so total outputs
    exactly match `total_reward_sats` without loss.
    """
    if total_reward_sats <= 0:
        raise ValueError("total_reward_sats must be positive")
    if pool_fee_percent < 0 or charity_split_percent < 0:
        raise ValueError("Fee and charity percentages must be non-negative")
    if pool_fee_percent + charity_split_percent >= 100.0:
        raise ValueError("Combined pool fee and charity split must be < 100%")

    for label, addr in (
        ("miner_address", miner_address),
        ("pool_treasury_address", pool_treasury_address),
        ("charity_address", charity_address),
    ):
        if not validate_xbt_address(addr):
            raise ValueError(f"Invalid XBT Bech32 {label}: {addr}")

    pool_sats = round(total_reward_sats * (pool_fee_percent / 100.0))
    charity_sats = round(total_reward_sats * (charity_split_percent / 100.0))
    miner_sats = total_reward_sats - pool_sats - charity_sats

    outputs = [
        CoinbaseOutput(
            role="miner",
            address=miner_address,
            satoshis=miner_sats,
            percent=round((miner_sats / total_reward_sats) * 100.0, 4),
        )
    ]
    if pool_sats > 0:
        outputs.append(
            CoinbaseOutput(
                role="pool_fee",
                address=pool_treasury_address,
                satoshis=pool_sats,
                percent=round((pool_sats / total_reward_sats) * 100.0, 4),
            )
        )
    if charity_sats > 0:
        outputs.append(
            CoinbaseOutput(
                role="charity_dev",
                address=charity_address,
                satoshis=charity_sats,
                percent=round((charity_sats / total_reward_sats) * 100.0, 4),
            )
        )
    return outputs
