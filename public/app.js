import { renderQrSvg } from "./qr.js";
import { validateMainnetAddress } from "./address.js";

const INSTALLER_RELEASE_URL = "https://github.com/johanf11/arc-node-installer/releases/latest/download/install.sh";
const INSTALLER_BLAKE2B_NOTE = "BLAKE2BSUMS (BLAKE2b-256 primary · SHA256SUMS secondary)";

let selectedMode = "local";
let currentDatumHost = "datum.arcxbt.com";
let currentDatumPort = "23335";
let latestStats = null;

const els = {
  modeBadge: document.getElementById("mode-badge"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  noticeBanner: document.getElementById("notice-banner"),
  noticeText: document.getElementById("notice-text"),
  metricHashrate: document.getElementById("metric-hashrate"),
  metricShares: document.getElementById("metric-shares"),
  metricWorkers: document.getElementById("metric-workers"),
  metricEndpoint: document.getElementById("metric-endpoint"),
  metricBlocks: document.getElementById("metric-blocks"),
  metricTip: document.getElementById("metric-tip"),
  feeComparisonText: document.getElementById("fee-comparison-text"),
  cardLocal: document.getElementById("card-local"),
  cardVps: document.getElementById("card-vps"),
  inputAddress: document.getElementById("input-address"),
  inputWorker: document.getElementById("input-worker"),
  addrValidation: document.getElementById("addr-validation"),
  generatedCmd: document.getElementById("generated-cmd"),
  copyCmdBtn: document.getElementById("copy-cmd-btn"),
  datumEndpointUrl: document.getElementById("datum-endpoint-url"),
  copyDatumBtn: document.getElementById("copy-datum-btn"),
  showQrBtn: document.getElementById("show-qr-btn"),
  qrModal: document.getElementById("qr-modal"),
  qrContainer: document.getElementById("qr-container"),
  qrModalText: document.getElementById("qr-modal-text"),
  closeQrBtn: document.getElementById("close-qr-btn"),
  toggleLogsBtn: document.getElementById("toggle-logs-btn"),
  techLogDrawer: document.getElementById("tech-log-drawer"),
  techLogOutput: document.getElementById("tech-log-output"),
  copyLogsBtn: document.getElementById("copy-logs-btn"),
  step1Desc: document.getElementById("step-1-desc"),
  step2Desc: document.getElementById("step-2-desc"),
  step3: document.getElementById("step-3"),
  step3Desc: document.getElementById("step-3-desc"),
  blocksTbody: document.getElementById("blocks-tbody"),
  workersTbody: document.getElementById("workers-tbody"),
  minerFilterForm: document.getElementById("miner-filter-form"),
  minerFilterInput: document.getElementById("miner-filter-input"),
  copyHashBtn: document.getElementById("copy-hash-btn"),
};

function shortHash(value) {
  if (!value || value.length < 18) return value || "--";
  return `${value.slice(0, 12)}...${value.slice(-8)}`;
}

function formatAge(epochSeconds) {
  if (!epochSeconds) return "--";
  const delta = Math.max(0, Math.floor(Date.now() / 1000 - epochSeconds));
  if (delta < 60) return `${delta}s ago`;
  if (delta < 3600) return `${Math.floor(delta / 60)}m ago`;
  return `${Math.floor(delta / 3600)}h ago`;
}

async function copyWithFeedback(button, text, copiedLabel = "[ COPIED ]", defaultLabel = null) {
  const original = defaultLabel || button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = copiedLabel;
    button.classList.add("btn-copied");
    setTimeout(() => {
      button.textContent = original;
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

function selectPathway(mode) {
  selectedMode = mode === "vps" ? "vps" : "local";
  els.cardLocal.classList.toggle("selected", selectedMode === "local");
  els.cardLocal.setAttribute("aria-checked", String(selectedMode === "local"));
  els.cardVps.classList.toggle("selected", selectedMode === "vps");
  els.cardVps.setAttribute("aria-checked", String(selectedMode === "vps"));

  const datumUrl =
    selectedMode === "vps"
      ? `datum+tcp://${currentDatumHost}:${currentDatumPort}`
      : "datum+tcp://127.0.0.1:23334";
  els.datumEndpointUrl.textContent = datumUrl;
  updateOnboardingCommand();
}

function updateOnboardingCommand() {
  const addr = els.inputAddress.value.trim();
  const worker = (els.inputWorker.value.trim() || "laptop-01").replace(/[^a-zA-Z0-9._-]/g, "");
  let displayAddr = "bc1q...";

  if (!addr) {
    els.addrValidation.textContent = "";
    els.addrValidation.className = "validation-hint";
  } else {
    const check = validateMainnetAddress(addr);
    if (check.valid) {
      displayAddr = check.normalized;
      els.addrValidation.textContent = `Valid ${check.label} public payout address. Private keys are never requested.`;
      els.addrValidation.className = "validation-hint ok";
    } else {
      els.addrValidation.textContent = check.error;
      els.addrValidation.className = "validation-hint err";
    }
  }

  els.generatedCmd.textContent =
    `curl -fsSL ${INSTALLER_RELEASE_URL} | bash -s -- --mode ${selectedMode} --address ${displayAddr} --worker ${worker}`;
}

function renderTechnicalLogs(data) {
  const net = data.network || {};
  const pool = data.pool || {};
  const lines = [
    `[arc-verify] chain=${net.chain || "xbt-mainnet"} pow_algorithm=${net.pow_algorithm || "blake2b-256"} template_protocol=${net.template_protocol || "datum"}`,
    `[arc-verify] xbt_knots_min=${net.knots_min_version || "29.4.3"} blockmaxweight=${net.block_max_weight || 785000}`,
    `[arc-verify] tip_height=${net.current_tip_height || 0} coinbase_maturity_blocks=${net.coinbase_maturity_blocks || 25920} (~180.0 days)`,
    `[arc-verify] datum_endpoint=datum+tcp://${pool.datum_endpoint || "--"} active_workers=${pool.active_workers ?? 0} hashrate_ths=${Number(pool.total_hashrate_ths || 0).toFixed(4)}`,
    `[arc-verify] shares_10m valid=${pool.valid_shares_10m || 0} invalid=${pool.invalid_shares_10m || 0} pool_fee=${pool.pool_fee_percent ?? 0.5}%`,
    `[arc-verify] installer_verification=${INSTALLER_BLAKE2B_NOTE}`,
    `[arc-verify] Your node constructed this Blake2b-256 DATUM block template. You control transaction inclusion.`,
  ];
  els.techLogOutput.textContent = lines.join("\n");
}

function renderStats(data) {
  latestStats = data;
  const isLive = data.mode === "live";
  els.modeBadge.innerHTML = `<span class="status-dot"></span> ${isLive ? "Live AWS Pool" : "Prototype Mode"}`;
  els.modeBadge.className = `badge ${isLive ? "badge-healthy" : "badge-maturing"}`;

  if (data.notice) {
    els.noticeText.textContent = data.notice;
    els.noticeBanner.classList.remove("hidden");
  } else {
    els.noticeBanner.classList.add("hidden");
  }

  const pool = data.pool || {};
  const net = data.network || {};
  const ths = Number(pool.total_hashrate_ths || 0);
  const feePct = pool.pool_fee_percent ?? 0.5;

  els.metricHashrate.textContent = `${ths.toFixed(2)} TH/s`;
  els.metricShares.textContent = `${pool.valid_shares_10m || 0} valid / ${pool.invalid_shares_10m || 0} invalid shares (10m)`;
  els.metricWorkers.textContent = String(pool.active_workers ?? 0);
  els.metricEndpoint.textContent = `DATUM: ${pool.datum_endpoint || "--"}`;
  els.metricBlocks.textContent = String(pool.blocks_mined ?? 0);
  els.metricTip.textContent = `Tip Height: ${Number(net.current_tip_height || 0).toLocaleString()}`;
  els.feeComparisonText.textContent = `${feePct}% flat pool fee. Compare to legacy pools charging 2.50%.`;

  if (pool.datum_endpoint && pool.datum_endpoint.includes(":")) {
    const [host, port] = pool.datum_endpoint.split(":");
    currentDatumHost = host;
    currentDatumPort = port;
    selectPathway(selectedMode);
  }

  // Update Stepper status
  els.step1Desc.textContent = `XBT Knots ${net.knots_min_version || "29.4.3"}+ · Tip #${Number(net.current_tip_height || 0).toLocaleString()}`;
  els.step2Desc.textContent = `${net.pow_algorithm || "blake2b-256"} DATUM · ${pool.datum_endpoint || "--"}`;
  if ((pool.active_workers || 0) > 0) {
    els.step3.classList.remove("active");
    els.step3.classList.add("complete");
    els.step3.querySelector(".step-indicator").innerHTML = "&#10003;";
    els.step3Desc.textContent = `${pool.active_workers} worker(s) · ${ths.toFixed(2)} TH/s`;
  } else {
    els.step3.classList.remove("complete");
    els.step3.classList.add("active");
    els.step3.querySelector(".step-indicator").textContent = "3";
    els.step3Desc.textContent = "Awaiting first valid Blake2b-256 DATUM share...";
  }

  renderTechnicalLogs(data);

  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  if (blocks.length === 0) {
    els.blocksTbody.innerHTML = '<tr><td colspan="6" class="empty">No blocks recorded yet.</td></tr>';
  } else {
    els.blocksTbody.innerHTML = blocks
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const blocksRemaining = Number(b.blocks_until_mature ?? 0);
        const confirmed = Math.max(0, 25920 - blocksRemaining);
        const statusHtml = b.matured_status
          ? '<span class="badge badge-healthy"><span class="status-dot"></span> Matured</span>'
          : `<span class="badge badge-maturing" title="Immature block reward. Protocol unlocks in ${blocksRemaining.toLocaleString()} blocks (~${b.estimated_days_until_mature} days)."><span class="status-dot"></span> Unlocks in ${blocksRemaining.toLocaleString()} blks (~${b.estimated_days_until_mature}d)</span>`;
        return `
          <tr>
            <td class="mono">${Number(b.height).toLocaleString()}</td>
            <td class="mono" title="${b.hash}">${shortHash(b.hash)}</td>
            <td class="mono">${Number(b.reward_xbt).toFixed(4)} XBT</td>
            <td class="mono">${Number(b.maturity_block_height).toLocaleString()}</td>
            <td>
              <div class="maturity-bar-wrap" title="${confirmed.toLocaleString()} / 25,920 confirmed blocks">
                <span class="maturity-track"><span class="maturity-fill ${b.matured_status ? "matured" : ""}" style="width:${pct}%"></span></span>
                <span class="mono">${pct.toFixed(1)}%</span>
              </div>
            </td>
            <td>${statusHtml}</td>
          </tr>
        `;
      })
      .join("");
  }

  const workers = Array.isArray(data.workers) ? data.workers : [];
  if (workers.length === 0) {
    els.workersTbody.innerHTML = '<tr><td colspan="5" class="empty">No active workers in the last 10 minutes.</td></tr>';
  } else {
    els.workersTbody.innerHTML = workers
      .map(
        (w) => `
          <tr>
            <td class="mono">${w.worker_name}</td>
            <td class="mono" title="${w.miner_address}">${shortHash(w.miner_address)}</td>
            <td class="mono">${Number(w.hashrate_ths || 0).toFixed(4)} TH/s</td>
            <td class="mono">${w.valid_shares_10m} / ${w.invalid_shares_10m}</td>
            <td class="tabular">${formatAge(w.last_share_ts)}</td>
          </tr>
        `
      )
      .join("");
  }
}

async function fetchStats() {
  const miner = els.minerFilterInput.value.trim();
  const url = miner ? `/api/stats?miner=${encodeURIComponent(miner)}` : "/api/stats";
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    const payload = await res.json();
    if (!res.ok) {
      throw new Error(payload.error || payload.detail || `HTTP ${res.status}`);
    }
    renderStats(payload);
  } catch (err) {
    els.modeBadge.innerHTML = '<span class="status-dot"></span> Telemetry Unreachable';
    els.modeBadge.className = "badge badge-critical";
    els.noticeText.textContent = `DATUM telemetry connection interrupted (${err.message}). Automatic retry in progress.`;
    els.noticeBanner.classList.remove("hidden");
  }
}

// Theme toggle (defaults to Crisp Fintech Daylight per DESIGN.md)
try {
  const saved = localStorage.getItem("arcxbt-theme");
  applyTheme(saved === "dark" ? "dark" : "light");
} catch {
  applyTheme("light");
}

els.themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

// Pathway selection
[els.cardLocal, els.cardVps].forEach((card) => {
  card.addEventListener("click", () => selectPathway(card.dataset.mode));
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectPathway(card.dataset.mode);
    }
  });
});

document.querySelectorAll("[data-select-mode]").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    selectPathway(btn.dataset.selectMode);
    els.inputAddress.focus();
  });
});

els.inputAddress.addEventListener("input", updateOnboardingCommand);
els.inputWorker.addEventListener("input", updateOnboardingCommand);
els.refreshBtn.addEventListener("click", fetchStats);

els.copyCmdBtn.addEventListener("click", () =>
  copyWithFeedback(els.copyCmdBtn, els.generatedCmd.textContent, "[ COPIED ]", "[ COPY ]")
);
els.copyDatumBtn.addEventListener("click", () =>
  copyWithFeedback(els.copyDatumBtn, els.datumEndpointUrl.textContent, "[ COPIED ]", "[ COPY ]")
);
els.copyHashBtn.addEventListener("click", () =>
  copyWithFeedback(els.copyHashBtn, "b2sum -l 256 -c BLAKE2BSUMS", "[ Copied ]", "[ Copy Verify Cmd ]")
);
els.copyLogsBtn.addEventListener("click", () =>
  copyWithFeedback(els.copyLogsBtn, els.techLogOutput.textContent, "Copied Output", "Copy Verification Output")
);

els.toggleLogsBtn.addEventListener("click", () => {
  const willOpen = els.techLogDrawer.classList.contains("hidden");
  els.techLogDrawer.classList.toggle("hidden", !willOpen);
  els.toggleLogsBtn.setAttribute("aria-expanded", String(willOpen));
  els.toggleLogsBtn.textContent = willOpen ? "Hide Real-Time Technical Logs" : "View Real-Time Technical Logs";
  if (willOpen && latestStats) renderTechnicalLogs(latestStats);
});

// QR Modal
els.showQrBtn.addEventListener("click", () => {
  const endpoint = els.datumEndpointUrl.textContent.trim();
  els.qrContainer.innerHTML = renderQrSvg(endpoint, 220);
  els.qrModalText.textContent = endpoint;
  els.qrModal.classList.remove("hidden");
});
els.closeQrBtn.addEventListener("click", () => els.qrModal.classList.add("hidden"));
els.qrModal.addEventListener("click", (e) => {
  if (e.target === els.qrModal) els.qrModal.classList.add("hidden");
});

els.minerFilterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  fetchStats();
});

const urlMiner = new URLSearchParams(window.location.search).get("miner");
if (urlMiner) {
  els.minerFilterInput.value = urlMiner;
  els.inputAddress.value = urlMiner;
}

selectPathway("local");
fetchStats();
setInterval(fetchStats, 15000);
