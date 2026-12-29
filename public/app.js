import { validateMainnetAddress } from "./address.js";

const INSTALLER_RELEASE_URL =
  "https://github.com/johanf11/arc-node-installer/releases/latest/download/install.sh";
const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

let activeMinerFilter = "";

const els = {
  modeBadge: document.getElementById("mode-badge"),
  modeBadgeText: document.getElementById("mode-badge-text"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  lookupForm: document.getElementById("lookup-form"),
  lookupInput: document.getElementById("lookup-input"),
  lookupHint: document.getElementById("lookup-hint"),
  clearFilterBtn: document.getElementById("clear-filter-btn"),
  workersSub: document.getElementById("workers-sub"),
  metricHashrate: document.getElementById("metric-hashrate"),
  metricWorkers: document.getElementById("metric-workers"),
  metricBlocks: document.getElementById("metric-blocks"),
  metricEndpoint: document.getElementById("metric-endpoint"),
  feeComparisonText: document.getElementById("fee-comparison-text"),
  workersTbody: document.getElementById("workers-tbody"),
  blocksTbody: document.getElementById("blocks-tbody"),
  inputAddress: document.getElementById("input-address"),
  addrValidation: document.getElementById("addr-validation"),
  generatedCmd: document.getElementById("generated-cmd"),
  copyCmdBtn: document.getElementById("copy-cmd-btn"),
  mrrPoolAddr: document.getElementById("mrr-pool-addr"),
  copyMrrBtn: document.getElementById("copy-mrr-btn"),
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortAddr(value) {
  if (!value || value.length < 18) return value || "--";
  return `${value.slice(0, 8)}...${value.slice(-6)}`;
}

function formatAge(epochSeconds) {
  if (!epochSeconds) return "--";
  const delta = Math.max(0, Math.floor(Date.now() / 1000 - epochSeconds));
  if (delta < 15) return "Just now";
  if (delta < 60) return `${delta}s ago`;
  if (delta < 3600) return `${Math.floor(delta / 60)}m ago`;
  return `${Math.floor(delta / 3600)}h ago`;
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  els.themeToggleBtn.textContent = isDark ? "Light" : "Dark";
  try {
    localStorage.setItem("arcxbt-theme", isDark ? "dark" : "light");
  } catch {
    // Ignore storage restriction
  }
}

function updateSetupCommand() {
  const raw = els.inputAddress.value.trim();
  let addr = "bc1q...";

  if (!raw) {
    els.addrValidation.textContent = "";
    els.addrValidation.className = "inline-note";
  } else {
    const check = validateMainnetAddress(raw);
    if (check.valid) {
      addr = check.normalized;
      els.addrValidation.textContent = `Valid ${check.label} address.`;
      els.addrValidation.className = "inline-note note-ok";
    } else {
      els.addrValidation.textContent = check.error;
      els.addrValidation.className = "inline-note note-err";
    }
  }

  els.generatedCmd.textContent = `curl -fsSL ${INSTALLER_RELEASE_URL} | bash -s -- --address ${addr}`;
}

function renderStats(data) {
  const isLive = data.mode === "live";
  els.modeBadge.className = `status-pill ${isLive ? "status-pill-green" : "status-pill-amber"}`;
  els.modeBadgeText.textContent = isLive ? "Live Pool" : "Preview Data";

  const pool = data.pool || {};
  const ths = Number(pool.total_hashrate_ths || 0);
  const feePct = pool.pool_fee_percent ?? 1;

  const endpoint = pool.datum_endpoint || "datum.arcxbt.com:23335";
  els.metricHashrate.textContent = `${ths.toFixed(2)} TH/s`;
  els.metricWorkers.textContent = String(pool.active_workers ?? 0);
  els.metricBlocks.textContent = String(pool.blocks_mined ?? 0);
  els.metricEndpoint.textContent = endpoint;
  if (els.mrrPoolAddr) els.mrrPoolAddr.textContent = endpoint;
  els.feeComparisonText.textContent = `${Number(feePct).toFixed(2)}% base`;

  if (activeMinerFilter) {
    els.workersSub.textContent = `Filtered to ${shortAddr(activeMinerFilter)}`;
    els.clearFilterBtn.classList.remove("hidden");
  } else {
    els.workersSub.textContent = "Live 10-minute hashrate and accepted shares";
    els.clearFilterBtn.classList.add("hidden");
  }

  const workers = Array.isArray(data.workers) ? data.workers : [];
  if (workers.length === 0) {
    els.workersTbody.innerHTML =
      '<tr><td colspan="5" class="empty-cell">No active miners in the last 10 minutes.</td></tr>';
  } else {
    els.workersTbody.innerHTML = workers
      .map(
        (w) => `
          <tr>
            <td class="mono">${escapeHtml(w.worker_name)}</td>
            <td class="mono" title="${escapeHtml(w.miner_address)}">${escapeHtml(shortAddr(w.miner_address))}</td>
            <td class="mono">${Number(w.hashrate_ths || 0).toFixed(2)} TH/s</td>
            <td class="mono">${Number(w.valid_shares_10m || 0).toLocaleString()}</td>
            <td class="tabular">${formatAge(w.last_share_ts)}</td>
          </tr>
        `
      )
      .join("");
  }

  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  if (blocks.length === 0) {
    els.blocksTbody.innerHTML =
      '<tr><td colspan="4" class="empty-cell">No blocks mined yet.</td></tr>';
  } else {
    els.blocksTbody.innerHTML = blocks
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const badge = b.matured_status
          ? '<span class="pill-mini pill-green">Spendable</span>'
          : `<span class="pill-mini pill-amber">~${escapeHtml(b.estimated_days_until_mature)}d left</span>`;
        return `
          <tr>
            <td class="mono">#${Number(b.height).toLocaleString()}</td>
            <td class="mono">${Number(b.reward_xbt).toFixed(4)} XBT</td>
            <td>
              <div class="inline-bar">
                <span class="slim-progress-track"><span class="slim-progress-fill" style="width:${pct}%"></span></span>
                <span class="mono">${pct.toFixed(1)}%</span>
              </div>
            </td>
            <td>${badge}</td>
          </tr>
        `;
      })
      .join("");
  }
}

async function fetchStats() {
  const url = activeMinerFilter
    ? `/api/stats?miner=${encodeURIComponent(activeMinerFilter)}`
    : "/api/stats";
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    renderStats(await res.json());
  } catch {
    els.modeBadge.className = "status-pill status-pill-red";
    els.modeBadgeText.textContent = "Offline";
  }
}

try {
  applyTheme(localStorage.getItem("arcxbt-theme") === "dark" ? "dark" : "light");
} catch {
  applyTheme("light");
}

els.themeToggleBtn.addEventListener("click", () => {
  applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
});

els.refreshBtn.addEventListener("click", () => fetchStats());

els.lookupForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const val = els.lookupInput.value.trim();
  els.lookupHint.classList.add("hidden");

  if (!val) {
    activeMinerFilter = "";
    fetchStats();
    return;
  }

  const upper = val.toUpperCase();
  if (PAIR_CODE_REGEX.test(upper)) {
    window.location.href = `/my-node?code=${encodeURIComponent(upper)}`;
    return;
  }

  const check = validateMainnetAddress(val);
  if (check.valid) {
    activeMinerFilter = check.normalized;
    fetchStats();
    return;
  }

  els.lookupHint.textContent = "Enter a pairing code like ARC-7K2M or a valid Bitcoin/XBT address (bc1q..., bc1p..., 1..., 3...).";
  els.lookupHint.classList.remove("hidden");
});

els.clearFilterBtn.addEventListener("click", () => {
  activeMinerFilter = "";
  els.lookupInput.value = "";
  fetchStats();
});

els.inputAddress.addEventListener("input", updateSetupCommand);

els.copyCmdBtn.addEventListener("click", async () => {
  const original = els.copyCmdBtn.textContent;
  try {
    await navigator.clipboard.writeText(els.generatedCmd.textContent);
    els.copyCmdBtn.textContent = "Copied";
    setTimeout(() => {
      els.copyCmdBtn.textContent = original;
    }, 1800);
  } catch {
    els.copyCmdBtn.textContent = "Failed";
    setTimeout(() => {
      els.copyCmdBtn.textContent = original;
    }, 1800);
  }
});

if (els.copyMrrBtn && els.mrrPoolAddr) {
  els.copyMrrBtn.addEventListener("click", async () => {
    const original = els.copyMrrBtn.textContent;
    try {
      await navigator.clipboard.writeText(els.mrrPoolAddr.textContent.trim());
      els.copyMrrBtn.textContent = "Copied";
      els.copyMrrBtn.classList.add("is-copied");
      setTimeout(() => {
        els.copyMrrBtn.textContent = original;
        els.copyMrrBtn.classList.remove("is-copied");
      }, 1800);
    } catch {
      els.copyMrrBtn.textContent = "Failed";
      setTimeout(() => {
        els.copyMrrBtn.textContent = original;
      }, 1800);
    }
  });
}

const initialMiner = new URLSearchParams(window.location.search).get("miner");
if (initialMiner) {
  activeMinerFilter = initialMiner.trim();
  els.lookupInput.value = activeMinerFilter;
  els.inputAddress.value = activeMinerFilter;
}

updateSetupCommand();
fetchStats();
setInterval(fetchStats, 15000);
