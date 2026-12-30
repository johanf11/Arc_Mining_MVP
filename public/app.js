import { validateMainnetAddress } from "./address.js";
import { initLanguageMenu, t } from "./i18n.js";
import { buildAiDiagnosticPrompt, buildAssistantUrls, showToast } from "./ai-handoff.js";

const INSTALLER_RELEASE_URL =
  "https://github.com/johanf11/arc-node-installer/releases/latest/download/install.sh";
const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

let activeMinerFilter = "";
let latestStatsData = null;
let selectedConnectMode = "pool";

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
  modeBtnPool: document.getElementById("mode-btn-pool"),
  modeBtnSolo: document.getElementById("mode-btn-solo"),
  connectModeSummary: document.getElementById("connect-mode-summary"),
  mrrPoolStrip: document.getElementById("mrr-pool-strip"),
  soloLocalStrip: document.getElementById("solo-local-strip"),
  inputAddress: document.getElementById("input-address"),
  inputWorker: document.getElementById("input-worker"),
  addrValidation: document.getElementById("addr-validation"),
  generatedCmd: document.getElementById("generated-cmd"),
  copyCmdBtn: document.getElementById("copy-cmd-btn"),
  mrrPoolAddr: document.getElementById("mrr-pool-addr"),
  copyMrrBtn: document.getElementById("copy-mrr-btn"),
  aiChatgptLink: document.getElementById("pool-ai-chatgpt-link"),
  aiClaudeLink: document.getElementById("pool-ai-claude-link"),
  aiCopyBtn: document.getElementById("pool-ai-copy-btn"),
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
  if (delta < 15) return t("time_just_now");
  if (delta < 60) return t("time_sec_ago", { n: delta });
  if (delta < 3600) return t("time_min_ago", { n: Math.floor(delta / 60) });
  return t("time_hr_ago", { n: Math.floor(delta / 3600) });
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  els.themeToggleBtn.textContent = isDark ? t("theme_light") : t("theme_dark");
  try {
    localStorage.setItem("arcxbt-theme", isDark ? "dark" : "light");
  } catch {
    // Ignore storage restriction
  }
}

function setConnectMode(mode) {
  selectedConnectMode = mode === "solo" ? "solo" : "pool";
  const isSolo = selectedConnectMode === "solo";

  if (els.modeBtnPool) {
    els.modeBtnPool.classList.toggle("is-active", !isSolo);
    els.modeBtnPool.setAttribute("aria-selected", String(!isSolo));
  }
  if (els.modeBtnSolo) {
    els.modeBtnSolo.classList.toggle("is-active", isSolo);
    els.modeBtnSolo.setAttribute("aria-selected", String(isSolo));
  }
  if (els.connectModeSummary) {
    els.connectModeSummary.innerHTML = isSolo ? t("mode_desc_solo") : t("mode_desc_pool");
  }
  if (els.mrrPoolStrip) {
    els.mrrPoolStrip.classList.toggle("hidden", isSolo);
  }
  if (els.soloLocalStrip) {
    els.soloLocalStrip.classList.toggle("hidden", !isSolo);
  }
  updateSetupCommand();
}

function updateSetupCommand() {
  const raw = els.inputAddress.value.trim();
  const workerRaw = els.inputWorker ? els.inputWorker.value.trim() : "";
  const worker = workerRaw.replace(/[^a-zA-Z0-9._-]/g, "").replace(/^\.+/, "").slice(0, 32);
  let addr = "bc1q...";

  if (!raw) {
    els.addrValidation.textContent = "";
    els.addrValidation.className = "inline-note";
  } else {
    const check = validateMainnetAddress(raw);
    if (check.valid) {
      addr = check.normalized;
      els.addrValidation.textContent = t("addr_valid", { label: check.label });
      els.addrValidation.className = "inline-note note-ok";
    } else {
      els.addrValidation.textContent = check.error;
      els.addrValidation.className = "inline-note note-err";
    }
  }

  const modeArg = selectedConnectMode === "solo" ? " --pool-mode solo" : "";
  const workerArg = worker ? ` --worker ${worker}` : "";
  els.generatedCmd.textContent = `curl -fsSL ${INSTALLER_RELEASE_URL} | bash -s --${modeArg} --address ${addr}${workerArg}`;
  updatePoolAiHandoff();
}

function getPoolAiPromptText() {
  const isSolo = selectedConnectMode === "solo";
  const endpoint = isSolo
    ? "127.0.0.1:23334 (local — needs public tunnel/VPS for MRR)"
    : (latestStatsData?.pool?.datum_endpoint || "datum.arcxbt.com:23335");
  const poolModeLabel = latestStatsData?.mode === "live" ? "pool live" : "pool preview";
  return buildAiDiagnosticPrompt({
    page: "Arc Mining Pool (/)",
    code: "unpaired",
    mode: isSolo ? "Solo / Self-Hosted (0% fee)" : "Arc Pool (1.00% base fee)",
    nodeState: isSolo ? "pending local install" : "not required for Arc Pool",
    gatewayState: poolModeLabel,
    tunnelHost: endpoint,
    payoutAddress: els.inputAddress ? els.inputAddress.value.trim() : "",
  });
}

function updatePoolAiHandoff() {
  if (!els.aiChatgptLink && !els.aiClaudeLink) return;
  const urls = buildAssistantUrls(getPoolAiPromptText());
  if (els.aiChatgptLink) els.aiChatgptLink.href = urls.chatgpt;
  if (els.aiClaudeLink) els.aiClaudeLink.href = urls.claude;
}

function renderStats(data) {
  latestStatsData = data;
  const isLive = data.mode === "live";
  els.modeBadge.className = `status-pill ${isLive ? "status-pill-green" : "status-pill-amber"}`;
  els.modeBadgeText.textContent = isLive ? t("pool_status_live") : t("pool_status_preview");

  const pool = data.pool || {};
  const ths = Number(pool.total_hashrate_ths || 0);
  const feePct = pool.pool_fee_percent ?? 1;

  const endpoint = pool.datum_endpoint || "datum.arcxbt.com:23335";
  els.metricHashrate.textContent = `${ths.toFixed(2)} TH/s`;
  els.metricWorkers.textContent = String(pool.active_workers ?? 0);
  els.metricBlocks.textContent = String(pool.blocks_mined ?? 0);
  els.metricEndpoint.textContent = endpoint;
  if (els.mrrPoolAddr) els.mrrPoolAddr.textContent = endpoint;
  els.feeComparisonText.textContent = t("fee_base", { pct: Number(feePct).toFixed(2) });

  if (activeMinerFilter) {
    els.workersSub.textContent = t("workers_filtered", { addr: shortAddr(activeMinerFilter) });
    els.clearFilterBtn.classList.remove("hidden");
  } else {
    els.workersSub.textContent = t("workers_sub");
    els.clearFilterBtn.classList.add("hidden");
  }

  const workers = Array.isArray(data.workers) ? data.workers : [];
  if (workers.length === 0) {
    els.workersTbody.innerHTML =
      `<tr><td colspan="5" class="empty-cell">${escapeHtml(t("workers_empty"))}</td></tr>`;
  } else {
    els.workersTbody.innerHTML = workers
      .map(
        (w) => `
          <tr>
            <td class="mono">${escapeHtml(w.worker_name)}</td>
            <td class="mono" title="${escapeHtml(w.miner_address)}">${escapeHtml(shortAddr(w.miner_address))}</td>
            <td class="mono">${Number(w.hashrate_ths || 0).toFixed(2)} TH/s</td>
            <td class="mono">${Number(w.valid_shares_10m || 0).toLocaleString()}</td>
            <td class="tabular">${escapeHtml(formatAge(w.last_share_ts))}</td>
          </tr>
        `
      )
      .join("");
  }

  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  if (blocks.length === 0) {
    els.blocksTbody.innerHTML =
      `<tr><td colspan="4" class="empty-cell">${escapeHtml(t("blocks_empty"))}</td></tr>`;
  } else {
    els.blocksTbody.innerHTML = blocks
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const badge = b.matured_status
          ? `<span class="pill-mini pill-green">${escapeHtml(t("status_spendable"))}</span>`
          : `<span class="pill-mini pill-amber">${escapeHtml(t("status_days_left", { days: b.estimated_days_until_mature }))}</span>`;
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
    els.modeBadgeText.textContent = t("pool_status_offline");
  }
}

initLanguageMenu(() => {
  const currentTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  applyTheme(currentTheme);
  setConnectMode(selectedConnectMode);
  if (latestStatsData) renderStats(latestStatsData);
});

if (els.modeBtnPool) {
  els.modeBtnPool.addEventListener("click", () => setConnectMode("pool"));
}
if (els.modeBtnSolo) {
  els.modeBtnSolo.addEventListener("click", () => setConnectMode("solo"));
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

  els.lookupHint.textContent = t("pool_lookup_error");
  els.lookupHint.classList.remove("hidden");
});

els.clearFilterBtn.addEventListener("click", () => {
  activeMinerFilter = "";
  els.lookupInput.value = "";
  fetchStats();
});

els.inputAddress.addEventListener("input", updateSetupCommand);
if (els.inputWorker) {
  els.inputWorker.addEventListener("input", updateSetupCommand);
}

els.copyCmdBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.generatedCmd.textContent);
    els.copyCmdBtn.textContent = t("btn_copied");
    setTimeout(() => {
      els.copyCmdBtn.textContent = t("btn_copy_setup");
    }, 1800);
  } catch {
    els.copyCmdBtn.textContent = t("btn_failed");
    setTimeout(() => {
      els.copyCmdBtn.textContent = t("btn_copy_setup");
    }, 1800);
  }
});

if (els.copyMrrBtn && els.mrrPoolAddr) {
  els.copyMrrBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(els.mrrPoolAddr.textContent.trim());
      els.copyMrrBtn.textContent = t("btn_copied");
      els.copyMrrBtn.classList.add("is-copied");
      setTimeout(() => {
        els.copyMrrBtn.textContent = t("btn_copy");
        els.copyMrrBtn.classList.remove("is-copied");
      }, 1800);
    } catch {
      els.copyMrrBtn.textContent = t("btn_failed");
      setTimeout(() => {
        els.copyMrrBtn.textContent = t("btn_copy");
      }, 1800);
    }
  });
}

if (els.aiCopyBtn) {
  els.aiCopyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getPoolAiPromptText());
      showToast("Redacted AI prompt & status copied");
    } catch {
      showToast("Could not access clipboard");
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

// Auto-refresh immediately when returning to a backgrounded/throttled tab
let lastPoolWakeAt = 0;
function wakeAndFetchPool() {
  const now = Date.now();
  if (now - lastPoolWakeAt < 2500) return;
  lastPoolWakeAt = now;
  fetchStats();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") wakeAndFetchPool();
});
window.addEventListener("focus", wakeAndFetchPool);
