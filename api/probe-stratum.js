/**
 * Vercel Serverless API — External Stratum / TCP Pre-Flight Probe
 *
 *   GET /api/probe-stratum?host=<public-host>&port=<1..65535>
 *
 * Security & SSRF guardrails:
 *   - Rejects loopback, RFC1918, CGNAT, link-local, `.local`, IPv6 ULA/link-local
 *     both before DNS resolution and on every resolved IP address.
 *   - Per-IP in-memory rate limit (20 probes / 60s).
 *   - Connects to the resolved public IP directly with a strict 3s timeout,
 *     sends a single Stratum v1 `mining.subscribe` JSON-RPC line, and verifies
 *     whether a Stratum JSON-RPC response is received.
 */

import dns from "node:dns/promises";
import net from "node:net";
import { isPrivateOrLocalHost } from "./node-status.js";

const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT = 20;
const PROBE_TIMEOUT_MS = 3000;
const rateBuckets = new Map();

export function _resetProbeRateLimit() {
  rateBuckets.clear();
}

function getClientIp(req) {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || "unknown";
}

function checkRateLimit(ip, now = Date.now()) {
  const bucket = Math.floor(now / RATE_WINDOW_MS);
  const key = `${ip}:${bucket}`;
  for (const [k, v] of rateBuckets.entries()) {
    if (v.expiresAt <= now) rateBuckets.delete(k);
  }
  const entry = rateBuckets.get(key) || { count: 0, expiresAt: (bucket + 1) * RATE_WINDOW_MS };
  entry.count += 1;
  rateBuckets.set(key, entry);
  return entry.count <= RATE_LIMIT;
}

export function probeStratumTcp(targetIp, port, timeoutMs = PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const started = Date.now();
    let settled = false;
    let tcpConnected = false;
    let buffer = "";

    const socket = net.createConnection({ host: targetIp, port });
    socket.setTimeout(timeoutMs);

    const finish = (result) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // Ignore cleanup errors
      }
      resolve({
        ...result,
        latency_ms: Math.max(1, Date.now() - started),
      });
    };

    socket.on("connect", () => {
      tcpConnected = true;
      try {
        socket.write('{"id":1,"method":"mining.subscribe","params":["arc-preflight/1.0"]}\n');
      } catch {
        finish({ reachable: true, tcp_connected: true, stratum_handshake: false, reason: "write_failed" });
      }
    });

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      if (buffer.length > 4096 || buffer.includes("\n")) {
        const firstLine = buffer.split(/\r?\n/)[0].trim();
        let handshakeOk = false;
        try {
          const parsed = JSON.parse(firstLine);
          if (parsed && typeof parsed === "object" && ("result" in parsed || "error" in parsed || "method" in parsed)) {
            handshakeOk = parsed.error == null || Boolean(parsed.result);
          }
        } catch {
          handshakeOk = false;
        }
        finish({
          reachable: tcpConnected,
          tcp_connected: tcpConnected,
          stratum_handshake: handshakeOk,
          reason: handshakeOk ? "ok" : "non_stratum_response",
        });
      }
    });

    socket.on("timeout", () => {
      finish({
        reachable: tcpConnected,
        tcp_connected: tcpConnected,
        stratum_handshake: false,
        reason: tcpConnected ? "stratum_timeout" : "tcp_timeout",
      });
    });

    socket.on("error", (err) => {
      finish({
        reachable: false,
        tcp_connected: false,
        stratum_handshake: false,
        reason: err?.code || "tcp_error",
      });
    });

    socket.on("end", () => {
      finish({
        reachable: tcpConnected,
        tcp_connected: tcpConnected,
        stratum_handshake: false,
        reason: tcpConnected ? "closed_before_reply" : "closed",
      });
    });
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const host = typeof req.query?.host === "string" ? req.query.host.trim() : "";
  const port = Number.parseInt(String(req.query?.port || ""), 10);

  if (!host || isPrivateOrLocalHost(host)) {
    return res.status(400).json({
      reachable: false,
      tcp_connected: false,
      stratum_handshake: false,
      error: "Host must be a valid public hostname or IP address (local/private endpoints cannot be probed).",
    });
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return res.status(400).json({
      reachable: false,
      tcp_connected: false,
      stratum_handshake: false,
      error: "Port must be an integer between 1 and 65535.",
    });
  }

  if (!checkRateLimit(getClientIp(req))) {
    return res.status(429).json({
      reachable: false,
      tcp_connected: false,
      stratum_handshake: false,
      error: "Too many probe requests. Please wait a moment and try again.",
    });
  }

  let resolvedIp = host;
  if (!net.isIP(host)) {
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records || records.length === 0) {
        return res.status(200).json({
          reachable: false,
          tcp_connected: false,
          stratum_handshake: false,
          host,
          port,
          reason: "dns_no_records",
          checked_at: new Date().toISOString(),
        });
      }
      for (const rec of records) {
        if (isPrivateOrLocalHost(rec.address)) {
          return res.status(400).json({
            reachable: false,
            tcp_connected: false,
            stratum_handshake: false,
            error: "Resolved address is private or local; refusing to probe.",
          });
        }
      }
      resolvedIp = records[0].address;
    } catch {
      return res.status(200).json({
        reachable: false,
        tcp_connected: false,
        stratum_handshake: false,
        host,
        port,
        reason: "dns_lookup_failed",
        checked_at: new Date().toISOString(),
      });
    }
  }

  const probe = await probeStratumTcp(resolvedIp, port, PROBE_TIMEOUT_MS);
  return res.status(200).json({
    ...probe,
    host,
    port,
    checked_at: new Date().toISOString(),
  });
}
