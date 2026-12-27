/**
 * Browser-side cryptographic Bitcoin / XBT mainnet public address validator
 * & secret rejection (zero external dependencies, synchronous).
 *
 * Mirrors `api/_lib/address.js` and `johanf11/arc-node-installer/lib/address.sh`:
 *   - SegWit v0 (`bc1q...`, BIP-173 Bech32, 20 or 32 bytes)
 *   - Taproot v1 (`bc1p...`, BIP-350 Bech32m, 32 bytes)
 *   - Legacy P2PKH (`1...`, Base58Check version 0x00)
 *   - Legacy P2SH (`3...`, Base58Check version 0x05)
 *   - Rejects WIF, xprv/yprv/zprv/tprv, BIP-38, 64-hex private keys, PEM keys,
 *     and >=12-word seed phrases without echoing the rejected input.
 */

const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_MAP = new Map([...BECH32_CHARSET].map((ch, idx) => [ch, idx]));

const BASE58_CHARSET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map([...BASE58_CHARSET].map((ch, idx) => [ch, idx]));

const BECH32_CONST = 1;
const BECH32M_CONST = 0x2bc830a3;
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

const RE_XPRV = /^(xprv|yprv|zprv|tprv|uprv|vprv|Yprv|Zprv|Uprv|Vprv)[1-9A-HJ-NP-Za-km-z]+$/;
const RE_WIF = /^[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}$/;
const RE_BIP38 = /^6P[1-9A-HJ-NP-Za-km-z]{56}$/;
const RE_HEX64 = /^(0x|0X)?[0-9a-fA-F]{64}$/;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Bytes(msg) {
  const bitLen = msg.length * 8;
  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000) >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => outView.setUint32(i * 4, v, false));
  return out;
}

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
    return { valid: false, error: "Invalid Bech32/Bech32m address length." };
  }
  const lower = input.toLowerCase();
  if (input !== lower && input !== input.toUpperCase()) {
    return { valid: false, error: "Bech32/Bech32m addresses cannot mix upper and lower case." };
  }
  const dataPart = lower.slice(3);
  if (dataPart.length < 6) {
    return { valid: false, error: "Bech32/Bech32m data part is too short." };
  }
  const values = [];
  for (const ch of dataPart) {
    const v = BECH32_MAP.get(ch);
    if (v === undefined) return { valid: false, error: "Invalid Bech32/Bech32m character." };
    values.push(v);
  }
  const polymod = bech32Polymod([3, 3, 0, 2, 3, ...values]);
  const witver = values[0];
  if (witver === 0 && polymod !== BECH32_CONST) {
    return { valid: false, error: "BIP-173 Bech32 checksum failed." };
  }
  if (witver === 1 && polymod !== BECH32M_CONST) {
    return { valid: false, error: "BIP-350 Bech32m checksum failed." };
  }
  if (witver !== 0 && witver !== 1) {
    return { valid: false, error: "Unsupported witness version (use bc1q or bc1p)." };
  }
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
    return { valid: false, error: "Invalid Bech32/Bech32m padding." };
  }
  if (witver === 0 && progLen === 20) return { valid: true, type: "p2wpkh", label: "SegWit v0 (Bech32)", normalized: lower };
  if (witver === 0 && progLen === 32) return { valid: true, type: "p2wsh", label: "SegWit v0 Script (Bech32)", normalized: lower };
  if (witver === 1 && progLen === 32) return { valid: true, type: "p2tr", label: "Taproot v1 (Bech32m)", normalized: lower };
  return { valid: false, error: "Invalid witness program length." };
}

function validateBase58CheckMainnet(input) {
  if (input.length < 25 || input.length > 35) {
    return { valid: false, error: "Invalid Base58Check address length." };
  }
  let num = 0n;
  for (const ch of input) {
    const val = BASE58_MAP.get(ch);
    if (val === undefined) return { valid: false, error: "Invalid Base58 character." };
    num = num * 58n + BigInt(val);
  }
  const hex = num === 0n ? "" : num.toString(16);
  const padded = hex.length % 2 === 1 ? `0${hex}` : hex;
  const rawBytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < rawBytes.length; i++) {
    rawBytes[i] = Number.parseInt(padded.slice(i * 2, i * 2 + 2), 16);
  }
  let leadingZeros = 0;
  for (const ch of input) {
    if (ch === "1") leadingZeros++;
    else break;
  }
  const decoded = new Uint8Array(leadingZeros + rawBytes.length);
  decoded.set(rawBytes, leadingZeros);
  if (decoded.length !== 25) {
    return { valid: false, error: "Invalid Base58Check decoded length." };
  }
  const payload = decoded.slice(0, 21);
  const checksum = decoded.slice(21, 25);
  const expected = sha256Bytes(sha256Bytes(payload)).slice(0, 4);
  for (let i = 0; i < 4; i++) {
    if (checksum[i] !== expected[i]) {
      return { valid: false, error: "Base58Check checksum failed." };
    }
  }
  if (payload[0] === 0x00) return { valid: true, type: "p2pkh", label: "Legacy P2PKH", normalized: input };
  if (payload[0] === 0x05) return { valid: true, type: "p2sh", label: "Legacy P2SH", normalized: input };
  return { valid: false, error: "Unsupported Base58Check network version." };
}

export function validateMainnetAddress(raw) {
  if (typeof raw !== "string") return { valid: false, error: "Enter a public XBT/Bitcoin mainnet address." };
  const secretKind = detectSecretInput(raw);
  if (secretKind) {
    return {
      valid: false,
      isSecret: true,
      error: `SECURITY WARNING: Rejected ${secretKind}. Never paste private keys or seed phrases.`,
    };
  }
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return { valid: false, error: "Enter a valid XBT/Bitcoin mainnet address (bc1q..., bc1p..., 1..., or 3...)." };
  }
  if (trimmed.toLowerCase().startsWith("bc1")) {
    return validateBech32Mainnet(trimmed);
  }
  if (trimmed.startsWith("1") || trimmed.startsWith("3")) {
    return validateBase58CheckMainnet(trimmed);
  }
  return {
    valid: false,
    error: "Enter a valid Bitcoin/XBT mainnet address (bc1q..., bc1p..., 1..., or 3...).",
  };
}
