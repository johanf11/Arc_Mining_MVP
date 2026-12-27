/**
 * Cryptographic Bitcoin / XBT mainnet public address validation & secret rejection.
 *
 * Mirrors `johanf11/arc-node-installer/lib/address.sh` (ADR-007):
 *   - SegWit v0: `bc1q...` (BIP-173 Bech32 checksum, 20-byte p2wpkh or 32-byte p2wsh)
 *   - Taproot v1: `bc1p...` (BIP-350 Bech32m checksum, 32-byte p2tr)
 *   - Legacy P2PKH: `1...` (Base58Check double-SHA256, version 0x00, 21-byte payload)
 *   - Legacy P2SH: `3...` (Base58Check double-SHA256, version 0x05, 21-byte payload)
 *   - Rejects WIF, xprv/yprv/zprv/tprv, BIP-38, 64-hex private keys, PEM keys,
 *     and >=12-word seed phrases WITHOUT echoing the rejected input.
 *
 * Pure JS + Node built-in `node:crypto` (zero external dependencies).
 */

import crypto from "node:crypto";

const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_MAP = new Map([...BECH32_CHARSET].map((ch, idx) => [ch, idx]));

const BASE58_CHARSET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map([...BASE58_CHARSET].map((ch, idx) => [ch, idx]));

const BECH32_CONST = 1;
const BECH32M_CONST = 0x2bc830a3;
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

const LEGACY_XBT_REGEX = /^xbt1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,59}$/;

const RE_XPRV = /^(xprv|yprv|zprv|tprv|uprv|vprv|Yprv|Zprv|Uprv|Vprv)[1-9A-HJ-NP-Za-km-z]+$/;
const RE_WIF = /^[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}$/;
const RE_BIP38 = /^6P[1-9A-HJ-NP-Za-km-z]{56}$/;
const RE_HEX64 = /^(0x|0X)?[0-9a-fA-F]{64}$/;

/**
 * Detect secret-like material without ever echoing the input.
 * Returns a safe category label if secret-like, or null if clean.
 */
export function detectSecretInput(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  if (raw.includes("PRIVATE KEY")) return "PEM private key";
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  if (tokens.length >= 12) return "recovery/seed phrase";
  for (const tok of tokens) {
    if (RE_XPRV.test(tok)) return "extended private key";
    if (RE_WIF.test(tok)) return "WIF private key";
    if (RE_BIP38.test(tok)) return "encrypted BIP-38 private key";
    if (RE_HEX64.test(tok)) return "raw 64-hex private key";
  }
  return null;
}

function bech32Polymod(values) {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) {
      if ((top >>> i) & 1) chk ^= GENERATORS[i];
    }
  }
  return chk >>> 0;
}

function validateBech32Mainnet(input) {
  if (input.length < 9 || input.length > 90) {
    return { valid: false, error: "Invalid Bech32/Bech32m address length" };
  }
  const lower = input.toLowerCase();
  const upper = input.toUpperCase();
  if (input !== lower && input !== upper) {
    return { valid: false, error: "Bech32/Bech32m address cannot mix case" };
  }
  if (!lower.startsWith("bc1")) {
    return { valid: false, error: "Unsupported Bech32 prefix (expected bc1q... or bc1p...)" };
  }
  const dataPart = lower.slice(3);
  if (dataPart.length < 6) {
    return { valid: false, error: "Bech32/Bech32m data part is too short" };
  }
  const values = [];
  for (const ch of dataPart) {
    const v = BECH32_MAP.get(ch);
    if (v === undefined) {
      return { valid: false, error: "Invalid Bech32/Bech32m character" };
    }
    values.push(v);
  }

  // Expanded HRP for "bc": [3, 3, 0, 2, 3]
  const polymod = bech32Polymod([3, 3, 0, 2, 3, ...values]);
  const witver = values[0];
  if (witver === 0) {
    if (polymod !== BECH32_CONST) {
      return { valid: false, error: "BIP-173 Bech32 checksum failed" };
    }
  } else if (witver === 1) {
    if (polymod !== BECH32M_CONST) {
      return { valid: false, error: "BIP-350 Bech32m checksum failed" };
    }
  } else {
    return { valid: false, error: "Unsupported witness version (only bc1q and bc1p supported)" };
  }

  // Convert 5-bit payload (between witver and 6-char checksum) to 8-bit bytes without padding
  let acc = 0;
  let bits = 0;
  let progLen = 0;
  for (let i = 1; i < values.length - 6; i++) {
    acc = (acc << 5) | values[i];
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      progLen += 1;
      acc &= (1 << bits) - 1;
    }
  }
  if (bits >= 5 || (bits > 0 && acc !== 0)) {
    return { valid: false, error: "Invalid Bech32/Bech32m padding" };
  }

  if (witver === 0 && progLen === 20) return { valid: true, type: "p2wpkh", normalized: lower };
  if (witver === 0 && progLen === 32) return { valid: true, type: "p2wsh", normalized: lower };
  if (witver === 1 && progLen === 32) return { valid: true, type: "p2tr", normalized: lower };
  return { valid: false, error: "Invalid witness program length" };
}

function validateBase58CheckMainnet(input) {
  if (input.length < 25 || input.length > 35) {
    return { valid: false, error: "Invalid Base58Check address length" };
  }
  let num = 0n;
  for (const ch of input) {
    const val = BASE58_MAP.get(ch);
    if (val === undefined) {
      return { valid: false, error: "Invalid Base58 character" };
    }
    num = num * 58n + BigInt(val);
  }

  // Decode BigInt into bytes
  const hex = num === 0n ? "" : num.toString(16);
  const paddedHex = hex.length % 2 === 1 ? `0${hex}` : hex;
  const rawBytes = paddedHex ? Buffer.from(paddedHex, "hex") : Buffer.alloc(0);

  let leadingZeros = 0;
  for (const ch of input) {
    if (ch === "1") leadingZeros++;
    else break;
  }
  const decoded = Buffer.concat([Buffer.alloc(leadingZeros), rawBytes]);
  if (decoded.length !== 25) {
    return { valid: false, error: "Invalid Base58Check decoded length" };
  }

  const payload = decoded.subarray(0, 21);
  const checksum = decoded.subarray(21, 25);
  const hash1 = crypto.createHash("sha256").update(payload).digest();
  const hash2 = crypto.createHash("sha256").update(hash1).digest();
  if (!crypto.timingSafeEqual(checksum, hash2.subarray(0, 4))) {
    return { valid: false, error: "Base58Check checksum failed" };
  }

  const version = payload[0];
  if (version === 0x00) return { valid: true, type: "p2pkh", normalized: input };
  if (version === 0x05) return { valid: true, type: "p2sh", normalized: input };
  return { valid: false, error: "Unsupported Base58Check network version" };
}

/**
 * Validate a public Bitcoin / XBT mainnet payout address.
 * @param {string} raw
 * @param {{ allowLegacyXbt?: boolean }} [options]
 * @returns {{ valid: boolean, type?: string, normalized?: string, error?: string, isSecret?: boolean }}
 */
export function validateMainnetAddress(raw, options = {}) {
  if (typeof raw !== "string") {
    return { valid: false, error: "Address must be a string" };
  }
  const secretKind = detectSecretInput(raw);
  if (secretKind) {
    return {
      valid: false,
      isSecret: true,
      error: `Rejected secret material (${secretKind}). Never submit private keys or seed phrases.`,
    };
  }
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return { valid: false, error: "Address must not be empty or contain whitespace" };
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("bc1")) {
    return validateBech32Mainnet(trimmed);
  }
  if (trimmed.startsWith("1") || trimmed.startsWith("3")) {
    return validateBase58CheckMainnet(trimmed);
  }
  if (options.allowLegacyXbt && LEGACY_XBT_REGEX.test(trimmed)) {
    return { valid: true, type: "legacy-xbt", normalized: trimmed };
  }
  return {
    valid: false,
    error: "Invalid Bitcoin/XBT mainnet address (expected bc1q..., bc1p..., 1..., or 3...)",
  };
}
