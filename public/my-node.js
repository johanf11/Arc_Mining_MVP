import { renderQrSvg } from "./qr.js";

const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const POLL_INTERVAL_MS = 12000; // 12s polling (within 10-15s spec)

let activeCode = "";
let latestStatus = null;
let pollTimer = null;

const els = {
  pairBadge: document.getElementById("pair-badge"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  pairForm: document.getElementById("pair-form"),
  pairCodeInput: document.getElementById("pair-code-input"),
  pairError: document.getElementById("pair-error"),
  pairErrorText: document.getElementById("pair-error-text"),
  staleBanner: document.getElementById("stale-banner"),
  staleBannerText: document.getElementById("stale-banner-text"),
  pairEmptyState: document.getElementById("pair-empty-state"),
  copyInstallerBtn: document.getElementById("copy-installer-btn"),
  nodeMetaStrip: document.getElementById("node-meta-strip"),
  metaPairCode: document.getElementById("meta-pair-code"),
  metaWorker: document.getElementById("meta-worker"),
  metaAddress: document.getElementById("meta-address"),
  metaUpdated: document.getElementById("meta-updated"),
  metaPoolLink: document.getElementById("meta-pool-link"),
  lightsGrid: document.getElementById("lights-grid"),
  // Light 1
  light1: document.getElementById("light-1"),
  light1Badge: document.getElementById("light-1-badge"),
  light1Status: document.getElementById("light-1-status"),
  l1Progress: document.getElementById("l1-progress"),
  l1Height: document.getElementById("l1-height"),
  l1Version: document.getElementById("l1-version"),
  l1Mode: document.getElementById("l1-mode"),
  l1ProgressFill: document.getElementById("l1-progress-fill"),
  l1StoppedBox: document.getElementById("l1-stopped-box"),
  copyRestartKnots: document.getElementById("copy-restart-knots"),
  // Light 2
  light2: document.getElementById("light-2"),
  light2Badge: document.getElementById("light-2-badge"),
  light2Status: document.getElementById("light-2-status"),
  l2Pool: document.getElementById("l2-pool"),
  l2Mode: document.getElementById("l2-mode"),
  l2Version: document.getElementById("l2-version"),
  l2Fee: document.getElementById("l2-fee"),
  l2SovereigntyPill: document.getElementById("l2-sovereignty-pill"),
  l2StoppedBox: document.getElementById("l2-stopped-box"),
  copyRestartGw: document.getElementById("copy-restart-gw"),
  // Light 3
  light3: document.getElementById("light-3"),
  light3Badge: document.getElementById("light-3-badge"),
  light3Status: document.getElementById("light-3-status"),
  l3Host: document.getElementById("l3-host"),
  l3Port: document.getElementById("l3-port"),
  l3Worker: document.getElementById("l3-worker"),
  l3Password: document.getElementById("l3-password"),
  copyL3Host: document.getElementById("copy-l3-host"),
  copyL3Port: document.getElementById("copy-l3-port"),
  copyL3Worker: document.getElementById("copy-l3-worker"),
  copyL3Password: document.getElementById("copy-l3-password"),
  showOrderQrBtn: document.getElementById("show-order-qr-btn"),
  // Light 4
  light4: document.getElementById("light-4"),
  light4Badge: document.getElementById("light-4-badge"),
  light4Status: document.getElementById("light-4-status"),
  l4Hashrate: document.getElementById("l4-hashrate"),
  l4Shares: document.getElementById("l4-shares"),
  l4LastShare: document.getElementById("l4-last-share"),
  l4BlocksWrap: document.getElementById("l4-blocks-wrap"),
  l4BlocksTbody: document.getElementById("l4-blocks-tbody"),
  // QR Modal
  qrModal: document.getElementById("qr-modal"),
  qrContainer: document.getElementById("qr-container"),
  qrModalText: document.getElementById("qr-modal-text"),
  closeQrBtn: document.getElementById("close-qr-btn"),
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortAddr(addr) {
  if (!addr || addr.length < 18) return addr || "--";
  return `${addr.slice(0, 12)}...${addr.slice(-8)}`;
}

function formatAgeSeconds(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

function formatEpochAge(epochSec) {
  if (!epochSec) return "--";
  return formatAgeSeconds(Date.now() / 1000 - epochSec);
}

async function copyWithFeedback(button, text, copiedLabel = "[ COPIED ]", defaultLabel = "[ COPY ]") {
  if (!text || text === "--") return;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = copiedLabel;
    button.classList.add("btn-copied");
    setTimeout(() => {
      button.textContent = defaultLabel;
      button.classList.remove("btn-copied");
    }, 2000);
  } catch {
    button.textContent = "Select & Copy";
  }
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  els.themeToggleBtn.textContent = isDark ? "Daylight Mode" : "Studio Carbon";
  try {
    localStorage.setItem("arcxbt-theme", isDark ? "dark" : "light");
  } catch {
    // Ignore storage restriction
  }
}

function setLightState(cardEl, badgeEl, state, badgeLabel) {
  cardEl.dataset.state = state;
  const cls =
    state === "green"
      ? "badge badge-healthy"
      : state === "red"
        ? "badge badge-critical"
        : "badge badge-maturing";
  badgeEl.className = cls;
  badgeEl.innerHTML = `<span class="status-dot"></span> ${escapeHtml(badgeLabel)}`;
}

function showError(msg) {
  els.pairErrorText.textContent = msg;
  els.pairError.classList.remove("hidden");
}

function clearError() {
  els.pairError.classList.add("hidden");
  els.pairErrorText.textContent = "";
}

function renderNodeStatus(data) {
  latestStatus = data;
  clearError();
  els.pairEmptyState.classList.add("hidden");
  els.nodeMetaStrip.classList.remove("hidden");
  els.lightsGrid.classList.remove("hidden");

  els.pairBadge.className = data.stale ? "badge badge-maturing" : "badge badge-healthy";
  els.pairBadge.innerHTML = `<span class="status-dot"></span> ${escapeHtml(data.pair_code)}${data.stale ? " (Stale)" : " · Live"}`;

  els.metaPairCode.textContent = data.pair_code;
  els.metaWorker.textContent = data.worker_name || "default";
  els.metaAddress.textContent = shortAddr(data.miner_address);
  els.metaAddress.title = data.miner_address;
  els.metaUpdated.textContent = formatAgeSeconds(data.age_seconds);
  els.metaPoolLink.href = `/?miner=${encodeURIComponent(data.miner_address)}`;

  if (data.stale) {
    els.staleBannerText.textContent = `Last heartbeat received ${formatAgeSeconds(data.age_seconds)}. Run "arc-node watch" or "arc-node link" on your node to push a fresh status update.`;
    els.staleBanner.classList.remove("hidden");
  } else {
    els.staleBanner.classList.add("hidden");
  }

  // --- Light 1: Sovereign Node (Bitcoin Knots 29.4.3+ Blake2b-256) ---
  const node = data.node || {};
  const pct = Math.min(100, Math.max(0, Number(node.progress_pct || 0)));
  els.l1Progress.textContent = `${pct.toFixed(1)}%`;
  els.l1Height.textContent = node.tip_height ? `#${Number(node.tip_height).toLocaleString()}` : "--";
  els.l1Version.textContent = node.knots_version || "29.4.3+";
  els.l1Mode.textContent = node.mode === "vps" ? "Single-Tenant Cloud Instance" : "Local Sovereign Node";
  els.l1ProgressFill.style.width = `${pct}%`;
  els.l1ProgressFill.classList.toggle("matured", Boolean(node.synced));

  if (!node.running) {
    setLightState(els.light1, els.light1Badge, "red", "Stopped");
    els.light1Status.textContent = "Bitcoin Knots 29.4.3+ (Blake2b-256) is not running.";
    els.l1StoppedBox.classList.remove("hidden");
  } else if (node.synced) {
    setLightState(els.light1, els.light1Badge, "green", "Synced");
    els.light1Status.textContent = `Synced · Block #${Number(node.tip_height || 0).toLocaleString()} (Bitcoin Knots Blake2b-256).`;
    els.l1StoppedBox.classList.add("hidden");
  } else {
    setLightState(els.light1, els.light1Badge, "amber", `Syncing ${pct.toFixed(1)}%`);
    els.light1Status.textContent = `Syncing ${pct.toFixed(1)}% (quiet background mode) · Block #${Number(node.tip_height || 0).toLocaleString()}.`;
    els.l1StoppedBox.classList.add("hidden");
  }

  // --- Light 2: DATUM Gateway (ratum-gateway <-> Arc Mining Pool) ---
  const gw = data.gateway || {};
  const isSolo = gw.pool_mode === "solo";
  els.l2Pool.textContent = isSolo ? "Local Solo (127.0.0.1:8332)" : `${gw.pool_host || "datum.arcxbt.com"}:${gw.pool_port || 23335}`;
  els.l2Mode.textContent = isSolo ? "Solo" : "Arc Mining Pool (DATUM v3)";
  els.l2Version.textContent = `ratum-gateway ${gw.ratum_version || "0.1.74"}`;
  els.l2Fee.textContent = isSolo ? "0% (Solo)" : "0.5% flat";

  if (!gw.running) {
    setLightState(els.light2, els.light2Badge, "red", "Disconnected");
    els.light2Status.textContent = "ratum-gateway is offline. Start it to enable local Blake2b-256 block templates.";
    els.l2StoppedBox.classList.remove("hidden");
  } else if (gw.pool_connected) {
    setLightState(els.light2, els.light2Badge, "green", "Connected");
    els.light2Status.textContent = isSolo
      ? "Connected · Block Template Sovereignty ON (Solo Mode · 0% Transaction Processing Fee)."
      : "Connected · Block Template Sovereignty ON · 0.5% Transaction Processing Fee.";
    els.l2StoppedBox.classList.add("hidden");
  } else {
    setLightState(els.light2, els.light2Badge, "amber", "Connecting");
    els.light2Status.textContent = "Connecting ratum-gateway to Arc Mining Pool (DATUM v3)...";
    els.l2StoppedBox.classList.add("hidden");
  }

  // --- Light 3: Ready for Hash (Spot Hash Order Card) ---
  const stratum = data.stratum || {};
  const fullWorker = data.worker_name
    ? `${data.miner_address}.${data.worker_name}`
    : data.miner_address;
  const hostDisplay = stratum.public_host
    ? stratum.public_host
    : stratum.reachability === "lan"
      ? "Use your local LAN IP (see arc-node rental-card)"
      : "Local-only (run arc-node rental-card)";
  const portDisplay = stratum.public_port ? String(stratum.public_port) : "23334";
  const pwDisplay = stratum.password_hint || "x";

  els.l3Host.textContent = hostDisplay;
  els.l3Port.textContent = portDisplay;
  els.l3Worker.textContent = fullWorker;
  els.l3Password.textContent = pwDisplay;

  if (stratum.ready && (stratum.public_host || stratum.reachability === "lan" || stratum.reachability === "local")) {
    setLightState(els.light3, els.light3Badge, "green", "Ready for Hash");
    els.light3Status.innerHTML =
      'Stratum ingress is ready. Paste these fields into <strong>MiningRigRentals (Blake2B)</strong>, <strong>TideHash</strong>, <strong>RouteHash</strong>, or a local Blake2b ASIC.';
  } else if (gw.running) {
    setLightState(els.light3, els.light3Badge, "amber", "Starting Stratum");
    els.light3Status.textContent = "Gateway is running; waiting for Stratum port readiness...";
  } else {
    setLightState(els.light3, els.light3Badge, "red", "Not Ready");
    els.light3Status.textContent = "Start Bitcoin Knots and ratum-gateway before renting Blake2b spot hashrate.";
  }
}

function renderPoolStats(stats) {
  const workers = Array.isArray(stats?.workers) ? stats.workers : [];
  const blocks = Array.isArray(stats?.blocks) ? stats.blocks : [];

  const totalThs = workers.reduce((sum, w) => sum + Number(w.hashrate_ths || 0), 0);
  const validShares = workers.reduce((sum, w) => sum + Number(w.valid_shares_10m || 0), 0);
  const invalidShares = workers.reduce((sum, w) => sum + Number(w.invalid_shares_10m || 0), 0);
  const latestTs = workers.reduce((mx, w) => Math.max(mx, Number(w.last_share_ts || 0)), 0);

  els.l4Hashrate.textContent = `${totalThs.toFixed(2)} TH/s`;
  els.l4Shares.textContent = `${validShares} / ${invalidShares}`;
  els.l4LastShare.textContent = latestTs ? formatEpochAge(latestTs) : "--";

  if (validShares > 0 || totalThs > 0) {
    setLightState(els.light4, els.light4Badge, "green", "Mining Active");
    els.light4Status.textContent = `Mining Active! ${totalThs.toFixed(2)} TH/s · ${validShares} valid Blake2b-256 share(s) in the last 10 minutes.`;
  } else {
    setLightState(els.light4, els.light4Badge, "amber", "Waiting for Share");
    els.light4Status.textContent = "Waiting for your first valid Blake2b-256 share on Arc Mining Pool...";
  }

  if (blocks.length > 0) {
    els.l4BlocksWrap.classList.remove("hidden");
    els.l4BlocksTbody.innerHTML = blocks
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const rem = Number(b.blocks_until_mature ?? 0);
        const badge = b.matured_status
          ? '<span class="badge badge-healthy"><span class="status-dot"></span> Matured</span>'
          : `<span class="badge badge-maturing"><span class="status-dot"></span> ${rem.toLocaleString()} blks (~${escapeHtml(b.estimated_days_until_mature)}d)</span>`;
        return `
          <tr>
            <td class="mono">#${Number(b.height).toLocaleString()}</td>
            <td class="mono">${Number(b.reward_xbt).toFixed(4)} XBT</td>
            <td class="mono">#${Number(b.maturity_block_height).toLocaleString()}</td>
            <td>
              <div class="maturity-bar-wrap">
                <span class="maturity-track"><span class="maturity-fill ${b.matured_status ? "matured" : ""}" style="width:${pct}%"></span></span>
                <span class="mono">${pct.toFixed(1)}%</span>
              </div>
            </td>
            <td>${badge}</td>
          </tr>
        `;
      })
      .join("");
  } else {
    els.l4BlocksWrap.classList.add("hidden");
    els.l4BlocksTbody.innerHTML = "";
  }
}

async function pollPairedNode() {
  if (!activeCode) return;
  try {
    const res = await fetch(`/api/node-status?code=${encodeURIComponent(activeCode)}`, {
      headers: { Accept: "application/json" },
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 404) {
        els.pairBadge.className = "badge badge-maturing";
        els.pairBadge.innerHTML = `<span class="status-dot"></span> ${escapeHtml(activeCode)} Not Found`;
        showError(`Pairing code ${activeCode} was not found or expired (24h TTL). Run "arc-node link" on your node to push a fresh heartbeat.`);
      } else if (res.status === 429) {
        showError("Rate limit reached for pairing lookups. Automatic polling will resume shortly.");
      } else {
        showError(data.error || `Unable to load node status (HTTP ${res.status}).`);
      }
      return;
    }

    renderNodeStatus(data);

    // Fetch Light 4 live pool telemetry for this miner's public address
    if (data.miner_address) {
      try {
        const statsRes = await fetch(`/api/stats?miner=${encodeURIComponent(data.miner_address)}`, {
          headers: { Accept: "application/json" },
        });
        if (statsRes.ok) {
          const statsData = await statsRes.json();
          renderPoolStats(statsData);
        }
      } catch {
        // Keep Light 4 in waiting state if stats endpoint is transiently unreachable
      }
    }
  } catch {
    showError("Network connection interrupted while polling /api/node-status. Retrying automatically...");
  }
}

function activateCode(rawCode, pushHistory = true) {
  const cleaned = String(rawCode || "").trim().toUpperCase();
  els.pairCodeInput.value = cleaned;
  if (!cleaned) {
    activeCode = "";
    if (pollTimer) clearInterval(pollTimer);
    els.pairEmptyState.classList.remove("hidden");
    els.nodeMetaStrip.classList.add("hidden");
    els.lightsGrid.classList.add("hidden");
    clearError();
    return;
  }
  if (!PAIR_CODE_REGEX.test(cleaned)) {
    showError("Invalid pairing code format. Expected ARC-XXXX (letters/digits, e.g. ARC-7K2M).");
    return;
  }

  activeCode = cleaned;
  clearError();
  if (pushHistory) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("code", activeCode);
    window.history.replaceState({}, "", nextUrl.toString());
  }

  if (pollTimer) clearInterval(pollTimer);
  pollPairedNode();
  pollTimer = setInterval(pollPairedNode, POLL_INTERVAL_MS);
}

// Theme initialization
try {
  applyTheme(localStorage.getItem("arcxbt-theme") === "dark" ? "dark" : "light");
} catch {
  applyTheme("light");
}

els.themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

els.refreshBtn.addEventListener("click", () => pollPairedNode());

els.pairForm.addEventListener("submit", (e) => {
  e.preventDefault();
  activateCode(els.pairCodeInput.value, true);
});

els.copyInstallerBtn.addEventListener("click", () =>
  copyWithFeedback(
    els.copyInstallerBtn,
    "curl -fsSL https://github.com/johanf11/arc-node-installer/releases/latest/download/install.sh | bash"
  )
);
els.copyRestartKnots.addEventListener("click", () =>
  copyWithFeedback(els.copyRestartKnots, "arc-node restart knots")
);
els.copyRestartGw.addEventListener("click", () =>
  copyWithFeedback(els.copyRestartGw, "arc-node restart gateway")
);
els.copyL3Host.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Host, els.l3Host.textContent.trim())
);
els.copyL3Port.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Port, els.l3Port.textContent.trim())
);
els.copyL3Worker.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Worker, els.l3Worker.textContent.trim())
);
els.copyL3Password.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Password, els.l3Password.textContent.trim())
);

els.showOrderQrBtn.addEventListener("click", () => {
  const host = latestStatus?.stratum?.public_host || "127.0.0.1";
  const port = latestStatus?.stratum?.public_port || 23334;
  const stratumUri = `stratum+tcp://${host}:${port}`;
  els.qrContainer.innerHTML = renderQrSvg(stratumUri, 220);
  els.qrModalText.textContent = stratumUri;
  els.qrModal.classList.remove("hidden");
});
els.closeQrBtn.addEventListener("click", () => els.qrModal.classList.add("hidden"));
els.qrModal.addEventListener("click", (e) => {
  if (e.target === els.qrModal) els.qrModal.classList.add("hidden");
});

const initialCode = new URLSearchParams(window.location.search).get("code");
if (initialCode) {
  activateCode(initialCode, false);
}
