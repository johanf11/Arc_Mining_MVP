"""Canonical XBT (Blake2b-256) PoW, coinbase split, and maturity primitives.

XBT enforces Blake2b-256 Proof-of-Work and a ~180-day (25,920-block)
coinbase maturity period starting at block 979,919 under XBT Knots 29.4.3+.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

# Consensus parameters (XBT Knots 29.4.3+ Blake2b-256)
POW_ALGORITHM = "blake2b-256"
KNOTS_MIN_VERSION = "29.4.3"
BLOCK_MAX_WEIGHT = 785_000
COINBASE_MATURITY_BLOCKS = 25_920
COINBASE_MATURITY_ACTIVATION_HEIGHT = 979_919
TARGET_BLOCK_INTERVAL_SECONDS = 600
SATOSHIS_PER_XBT = 100_000_000

# Legacy xbt1 mock-only pattern (only accepted when allow_legacy_xbt=True)
XBT_BECH32_REGEX = re.compile(r"^xbt1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,59}$")

_BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
_BECH32_MAP = {ch: idx for idx, ch in enumerate(_BECH32_CHARSET)}
_BASE58_CHARSET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
_BASE58_MAP = {ch: idx for idx, ch in enumerate(_BASE58_CHARSET)}
_BECH32_GENERATORS = (0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3)
_BECH32_CONST = 1
_BECH32M_CONST = 0x2BC830A3

_RE_XPRV = re.compile(r"^(xprv|yprv|zprv|tprv|uprv|vprv|Yprv|Zprv|Uprv|Vprv)[1-9A-HJ-NP-Za-km-z]+$")
_RE_WIF = re.compile(r"^[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}$")
_RE_BIP38 = re.compile(r"^6P[1-9A-HJ-NP-Za-km-z]{56}$")
_RE_HEX64 = re.compile(r"^(0x|0X)?[0-9a-fA-F]{64}$")


def _is_secret_input(raw: str) -> bool:
    if "PRIVATE KEY" in raw:
        return True
    tokens = raw.strip().split()
    if len(tokens) >= 12:
        return True
    for tok in tokens:
        if (
            _RE_XPRV.match(tok)
            or _RE_WIF.match(tok)
            or _RE_BIP38.match(tok)
            or _RE_HEX64.match(tok)
        ):
            return True
    return False


def _bech32_polymod(values: list[int]) -> int:
    chk = 1
    for v in values:
        top = chk >> 25
        chk = ((chk & 0x1FFFFFF) << 5) ^ v
        for i in range(5):
            if (top >> i) & 1:
                chk ^= _BECH32_GENERATORS[i]
    return chk


def _validate_bech32_mainnet(addr: str) -> bool:
    if len(addr) < 9 or len(addr) > 90:
        return False
    lower = addr.lower()
    if addr != lower and addr != addr.upper():
        return False
    if not lower.startswith("bc1"):
        return False
    data_part = lower[3:]
    if len(data_part) < 6:
        return False
    try:
        values = [_BECH32_MAP[ch] for ch in data_part]
    except KeyError:
        return False

    polymod = _bech32_polymod([3, 3, 0, 2, 3, *values])
    witver = values[0]
    if witver == 0:
        if polymod != _BECH32_CONST:
            return False
    elif witver == 1:
        if polymod != _BECH32M_CONST:
            return False
    else:
        return False

    acc = 0
    bits = 0
    prog_len = 0
    for val in values[1:-6]:
        acc = (acc << 5) | val
        bits += 5
        while bits >= 8:
            bits -= 8
            prog_len += 1
            acc &= (1 << bits) - 1
    if bits >= 5 or (bits > 0 and acc != 0):
        return False

    if witver == 0 and prog_len in (20, 32):
        return True
    return witver == 1 and prog_len == 32


def _validate_base58check_mainnet(addr: str) -> bool:
    if len(addr) < 25 or len(addr) > 35:
        return False
    num = 0
    for ch in addr:
        val = _BASE58_MAP.get(ch)
        if val is None:
            return False
        num = num * 58 + val
    raw_bytes = num.to_bytes((num.bit_length() + 7) // 8, "big") if num else b""
    leading_zeros = len(addr) - len(addr.lstrip("1"))
    decoded = (b"\x00" * leading_zeros) + raw_bytes
    if len(decoded) != 25:
        return False
    payload, checksum = decoded[:21], decoded[21:]
    expected = hashlib.sha256(hashlib.sha256(payload).digest()).digest()[:4]
    if checksum != expected:
        return False
    return payload[0] in (0x00, 0x05)


def validate_xbt_address(address: str, *, allow_legacy_xbt: bool = False) -> bool:
    """Validate a public Bitcoin/XBT mainnet address (bc1q, bc1p, 1..., 3...).

    Rejects WIF keys, extended private keys, raw 64-hex keys, and seed phrases.
    """
    if not isinstance(address, str) or not address.strip():
        return False
    if _is_secret_input(address):
        return False
    clean = address.strip()
    if any(ch.isspace() for ch in clean):
        return False
    lower = clean.lower()
    if lower.startswith("bc1"):
        return _validate_bech32_mainnet(clean)
    if clean.startswith(("1", "3")):
        return _validate_base58check_mainnet(clean)
    return bool(allow_legacy_xbt and XBT_BECH32_REGEX.match(clean))


def blake2b_256(data: bytes) -> bytes:
    """Compute a 32-byte unkeyed Blake2b-256 digest."""
    return hashlib.blake2b(data, digest_size=32).digest()


def blake2b_header_hash_hex(header_bytes: bytes) -> str:
    """Compute big-endian display hex of an 80-byte XBT block header using Blake2b-256."""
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

    Active from block 979,919 under XBT Knots 29.4.3+: height + 25,920 (~180 days).
    """
    if block_height < 0:
        raise ValueError("block_height must be non-negative")
    return block_height + COINBASE_MATURITY_BLOCKS


def estimate_maturity_days(blocks_remaining: int) -> float:
    """Estimate remaining maturity period in days at the nominal 10-minute (600s) block interval."""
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
    charity_address: str = "",
    pool_fee_percent: float = 1.0,
    charity_split_percent: float = 0.0,
) -> list[CoinbaseOutput]:
    """Build non-custodial multi-output coinbase allocations (miner + pool fee + optional charity).

    Pool fees follow the dated schedule in docs/DECISIONS.md. Charity is optional and separate: it is
    omitted unless `charity_split_percent` is greater than zero. Rounding remainder
    satoshis always go to the miner output so total outputs exactly match
    `total_reward_sats` without loss.
    """
    if total_reward_sats <= 0:
        raise ValueError("total_reward_sats must be positive")
    if pool_fee_percent < 0 or charity_split_percent < 0:
        raise ValueError("Fee and charity percentages must be non-negative")
    if pool_fee_percent + charity_split_percent >= 100.0:
        raise ValueError("Combined pool fee and charity split must be < 100%")

    required_addrs = [
        ("miner_address", miner_address),
        ("pool_treasury_address", pool_treasury_address),
    ]
    if charity_split_percent > 0:
        required_addrs.append(("charity_address", charity_address))
    for label, addr in required_addrs:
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
