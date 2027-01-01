import { validateMainnetAddress } from "./address.js";
import { initLanguageMenu, t } from "./i18n.js";
import { buildAiDiagnosticPrompt, buildAssistantUrls, showToast } from "./ai-handoff.js";
import { renderLaunchBanner } from "./launch-banner.js";

const INSTALLER_RELEASE_URL =
  "https://github.com/buildquietly11/arc-node-installer/releases/latest/download/install.sh";
const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

function formatPoolFees(pool) {
  const datum = Number(pool?.datum_fee_percent ?? pool?.pool_fee_percent ?? 0).toFixed(2);
  const hosted = Number(pool?.hosted_stratum_fee_percent ?? 1).toFixed(2);
  const upcoming = pool?.fee_schedule?.datum?.upcoming_percent;
  const upcomingHosted = pool?.fee_schedule?.hosted_stratum?.upcoming_percent;
  if (upcoming != null && upcomingHosted != null) {
    return `DATUM ${datum}% · hosted Stratum ${hosted}% · then ${Number(upcoming).toFixed(2)}% / ${Number(upcomingHosted).toFixed(2)}%`;
  }
  return `DATUM ${datum}% · hosted Stratum ${hosted}%`;
}

let activeMinerFilter = "";
let latestStatsData = null;
let latestPairedNode = null;
let selectedConnectMode = "pool";

const KNOWN_EXTERNAL_POOLS = {
  "datum.lazarus-xbt.xyz": { name: "Lazarus Pool", url: "https://pool.lazarus-xbt.xyz" },
};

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
  externalPoolCard: document.getElementById("external-pool-card"),
  poolExtLabel: document.getElementById("pool-ext-label"),
  poolExtHost: document.getElementById("pool-ext-host"),
  poolExtRate: document.getElementById("pool-ext-rate"),
  poolExtDesc: document.getElementById("pool-ext-desc"),
  poolExtNodeLink: document.getElementById("pool-ext-node-link"),
  poolExtSiteLink: document.getElementById("pool-ext-site-link"),
  metricHashrate: document.getElementById("metric-hashrate"),
  metricWorkers: document.getElementById("metric-workers"),
  metricBlocks: document.getElementById("metric-blocks"),
  metricEndpoint: document.getElementById("metric-endpoint"),
  feeComparisonText: document.getElementById("fee-comparison-text"),
  workersTbody: document.getElementById("workers-tbody"),
  workersSharesHeading: document.getElementById("workers-shares-heading"),
  blocksTbody: document.getElementById("blocks-tbody"),
  modeBtnPool: document.getElementById("mode-btn-pool"),
  modeBtnSolo: document.getElementById("mode-btn-solo"),
  modeBtnCustom: document.getElementById("mode-btn-custom"),
  connectModeSummary: document.getElementById("connect-mode-summary"),
  customPoolFields: document.getElementById("custom-pool-fields"),
  inputCustomHost: document.getElementById("input-custom-host"),
  inputCustomPort: document.getElementById("input-custom-port"),
  inputCustomPubkey: document.getElementById("input-custom-pubkey"),
  customPoolValidation: document.getElementById("custom-pool-validation"),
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
  selectedConnectMode = mode === "solo" ? "solo" : mode === "custom" ? "custom" : "pool";
  const isPool = selectedConnectMode === "pool";
  const isSolo = selectedConnectMode === "solo";
  const isCustom = selectedConnectMode === "custom";

  if (els.modeBtnPool) {
    els.modeBtnPool.classList.toggle("is-active", isPool);
    els.modeBtnPool.setAttribute("aria-selected", String(isPool));
  }
  if (els.modeBtnSolo) {
    els.modeBtnSolo.classList.toggle("is-active", isSolo);
    els.modeBtnSolo.setAttribute("aria-selected", String(isSolo));
  }
  if (els.modeBtnCustom) {
    els.modeBtnCustom.classList.toggle("is-active", isCustom);
    els.modeBtnCustom.setAttribute("aria-selected", String(isCustom));
  }
  if (els.connectModeSummary) {
    els.connectModeSummary.innerHTML = isSolo
      ? t("mode_desc_solo")
      : isCustom
        ? t("mode_desc_custom")
        : t("mode_desc_pool");
  }
  if (els.customPoolFields) {
    els.customPoolFields.classList.toggle("hidden", !isCustom);
  }
  if (els.mrrPoolStrip) {
    els.mrrPoolStrip.classList.toggle("hidden", !isPool);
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

  let modeArg = "";
  if (selectedConnectMode === "solo") {
    modeArg = " --pool-mode solo";
    if (els.metricEndpoint) els.metricEndpoint.textContent = "127.0.0.1:23334 (Local)";
    if (els.feeComparisonText) els.feeComparisonText.textContent = "0.00% (Solo)";
  } else if (selectedConnectMode === "custom") {
    const hostRaw = els.inputCustomHost ? els.inputCustomHost.value.trim() : "";
    const portRaw = els.inputCustomPort ? els.inputCustomPort.value.trim() : "23335";
    const pubkeyRaw = els.inputCustomPubkey ? els.inputCustomPubkey.value.trim() : "";
    const safeHost = hostRaw.replace(/[^A-Za-z0-9.-]/g, "") || "<pool-host>";
    const safePort = /^\d{1,5}$/.test(portRaw) && Number(portRaw) >= 1 && Number(portRaw) <= 65535 ? portRaw : "23335";
    const validPubkey = /^[0-9a-fA-F]{128}$/.test(pubkeyRaw);
    const safePubkey = validPubkey ? pubkeyRaw.toLowerCase() : "<128-hex-pubkey>";

    if (els.customPoolValidation) {
      if (!hostRaw && !pubkeyRaw) {
        els.customPoolValidation.textContent = "";
        els.customPoolValidation.className = "inline-note";
      } else if (!hostRaw) {
        els.customPoolValidation.textContent = "Enter the custom DATUM pool hostname.";
        els.customPoolValidation.className = "inline-note note-err";
      } else if (pubkeyRaw && !validPubkey) {
        els.customPoolValidation.textContent = `DATUM pubkey must be 128 hex characters (${pubkeyRaw.length}/128).`;
        els.customPoolValidation.className = "inline-note note-err";
      } else if (validPubkey) {
        els.customPoolValidation.textContent = `Ready: ${safeHost}:${safePort} (valid 128-hex DATUM pubkey)`;
        els.customPoolValidation.className = "inline-note note-ok";
      } else {
        els.customPoolValidation.textContent = "Paste the pool's 128-hex DATUM public key to complete the command.";
        els.customPoolValidation.className = "inline-note";
      }
    }

    modeArg = ` --pool-mode pool --pool-host ${safeHost} --pool-port ${safePort} --pool-pubkey ${safePubkey}`;
    if (els.metricEndpoint) els.metricEndpoint.textContent = `${safeHost}:${safePort}`;
    if (els.feeComparisonText) els.feeComparisonText.textContent = "Set by custom pool";
  } else {
    const pool = latestStatsData?.pool || {};
    if (els.metricEndpoint) els.metricEndpoint.textContent = pool.datum_endpoint || "datum.arcxbt.com:23335";
    if (els.feeComparisonText) els.feeComparisonText.textContent = formatPoolFees(pool);
  }

  const workerArg = worker ? ` --worker ${worker}` : "";
  els.generatedCmd.textContent = `curl -fsSL ${INSTALLER_RELEASE_URL} | bash -s --${modeArg} --address ${addr}${workerArg}`;
  updatePoolAiHandoff();
}

function getPoolAiPromptText() {
  const isSolo = selectedConnectMode === "solo";
  const isCustom = selectedConnectMode === "custom";
  const customHost = els.inputCustomHost ? els.inputCustomHost.value.trim() : "";
  const customPort = els.inputCustomPort ? els.inputCustomPort.value.trim() || "23335" : "23335";
  const endpoint = isSolo
    ? "127.0.0.1:23334 (local — needs public tunnel/VPS for MRR)"
    : isCustom
      ? `${customHost || "<custom-pool-host>"}:${customPort}`
      : (latestStatsData?.pool?.datum_endpoint || "datum.arcxbt.com:23335");
  const poolModeLabel = latestStatsData?.mode === "live" ? "pool live" : "pool preview";
  return buildAiDiagnosticPrompt({
    page: "Arc Mining Pool (/)",
    code: "unpaired",
    mode: isSolo
      ? "Solo / Self-Hosted (0% fee)"
      : isCustom
        ? "Other / Custom DATUM Pool"
        : "Arc Pool (launch month DATUM 0% / hosted Stratum 1.00%; then DATUM 1.00% / Stratum 1.50%)",
    nodeState: isSolo || isCustom ? "pending local install" : "not required for Arc Pool",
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
  renderLaunchBanner(pool);
  const ths = Number(pool.total_hashrate_ths || 0);
  const endpoint = pool.datum_endpoint || "datum.arcxbt.com:23335";
  const stratumEndpoint = pool.stratum_endpoint || "stratum.arcxbt.com:23334";
  els.metricHashrate.textContent = `${ths.toFixed(2)} TH/s`;
  els.metricWorkers.textContent = String(pool.active_workers ?? 0);
  els.metricBlocks.textContent = String(pool.blocks_mined ?? 0);
  if (selectedConnectMode === "pool") {
    els.metricEndpoint.textContent = endpoint;
    els.feeComparisonText.textContent = formatPoolFees(pool);
  }
  if (els.mrrPoolAddr) els.mrrPoolAddr.textContent = stratumEndpoint;

  if (activeMinerFilter) {
    els.workersSub.textContent = t("workers_filtered", { addr: shortAddr(activeMinerFilter) });
    els.clearFilterBtn.classList.remove("hidden");
  } else {
    els.workersSub.textContent = t("workers_sub");
    els.clearFilterBtn.classList.add("hidden");
  }

  const workers = Array.isArray(data.workers) ? data.workers : [];
  const usesWindowShare = workers.some(
    (w) => w.valid_shares_10m == null && w.share_percent != null
  );
  if (els.workersSharesHeading) {
    els.workersSharesHeading.textContent = usesWindowShare ? t("th_window_share") : t("th_shares");
  }
  if (workers.length === 0) {
    els.workersTbody.innerHTML =
      `<tr><td colspan="5" class="empty-cell">${escapeHtml(t("workers_empty"))}</td></tr>`;
  } else {
    els.workersTbody.innerHTML = workers
      .map((w) => {
        let shareCell = "—";
        if (w.valid_shares_10m != null) {
          shareCell = Number(w.valid_shares_10m).toLocaleString();
        } else if (w.share_percent != null) {
          shareCell = `${Number(w.share_percent).toFixed(1)}%`;
        }
        return `
          <tr>
            <td class="mono">${escapeHtml(w.worker_name)}</td>
            <td class="mono" title="${escapeHtml(w.miner_address)}">${escapeHtml(shortAddr(w.miner_address))}</td>
            <td class="mono">${Number(w.hashrate_ths || 0).toFixed(2)} TH/s</td>
            <td class="mono">${escapeHtml(shareCell)}</td>
            <td class="tabular">${escapeHtml(formatAge(w.last_share_ts))}</td>
          </tr>
        `;
      })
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

function isExternalPool(gw) {
  if (!gw || gw.pool_mode !== "pool") return false;
  const host = String(gw.pool_host || "").trim().toLowerCase();
  if (!host) return false;
  return host !== "datum.arcxbt.com" && !host.endsWith(".arcxbt.com");
}

function getExternalPoolMeta(gw) {
  const host = String(gw?.pool_host || "").trim();
  const port = gw?.pool_port ? `:${gw.pool_port}` : "";
  const known = KNOWN_EXTERNAL_POOLS[host.toLowerCase()] || null;
  let url = null;
  if (typeof gw?.pool_url === "string" && /^https:\/\/[A-Za-z0-9.-]+/.test(gw.pool_url.trim())) {
    url = gw.pool_url.trim();
  } else if (known?.url) {
    url = known.url;
  }
  return {
    host,
    endpoint: host ? `${host}${port}` : "",
    name: known?.name || host,
    url,
  };
}

function renderExternalPoolCard() {
  if (!els.externalPoolCard) return;
  const nodeData = latestPairedNode;
  const gw = nodeData?.gateway || {};
  const isExt = isExternalPool(gw);
  const isSolo = gw.pool_mode === "solo";
  if (!nodeData || nodeData.stale || (!isExt && !isSolo)) {
    els.externalPoolCard.classList.add("hidden");
    return;
  }
  if (
    activeMinerFilter &&
    nodeData.miner_address &&
    activeMinerFilter.toLowerCase() !== String(nodeData.miner_address).toLowerCase()
  ) {
    els.externalPoolCard.classList.add("hidden");
    return;
  }

  const mining = nodeData.mining || {};
  const rate = Number(mining.hashrate_ths_realtime || 0);
  const workerLabel = nodeData.worker_name
    ? `${nodeData.worker_name} · ${nodeData.pair_code}`
    : nodeData.pair_code;

  els.externalPoolCard.classList.remove("hidden");

  if (isSolo) {
    if (els.poolExtLabel) {
      els.poolExtLabel.textContent = gw.running
        ? t("ext_pool_solo_connected")
        : t("ext_pool_solo_label");
    }
    if (els.poolExtHost) {
      els.poolExtHost.textContent = t("ext_pool_solo_host");
    }
    if (els.poolExtRate) {
      if (rate > 0) {
        els.poolExtRate.textContent = `${rate.toFixed(2)} TH/s`;
        els.poolExtRate.classList.remove("hidden");
      } else {
        els.poolExtRate.classList.add("hidden");
      }
    }
    if (els.poolExtDesc) {
      els.poolExtDesc.textContent = t("ext_pool_solo_desc", { worker: workerLabel });
    }
    if (els.poolExtNodeLink) {
      els.poolExtNodeLink.href = `/my-node?code=${encodeURIComponent(nodeData.pair_code)}`;
    }
    if (els.poolExtSiteLink) {
      els.poolExtSiteLink.classList.add("hidden");
    }
    return;
  }

  const meta = getExternalPoolMeta(gw);
  if (els.poolExtLabel) {
    els.poolExtLabel.textContent = gw.running
      ? t("ext_pool_connected", { name: meta.name })
      : t("ext_pool_configured", { name: meta.name });
  }
  if (els.poolExtHost) {
    els.poolExtHost.textContent = meta.endpoint;
  }
  if (els.poolExtRate) {
    if (rate > 0) {
      els.poolExtRate.textContent = `${rate.toFixed(2)} TH/s`;
      els.poolExtRate.classList.remove("hidden");
    } else {
      els.poolExtRate.classList.add("hidden");
    }
  }
  if (els.poolExtDesc) {
    els.poolExtDesc.textContent = t("ext_pool_desc_dash", { worker: workerLabel });
  }
  if (els.poolExtNodeLink) {
    els.poolExtNodeLink.href = `/my-node?code=${encodeURIComponent(nodeData.pair_code)}`;
  }
  if (els.poolExtSiteLink) {
    if (meta.url) {
      els.poolExtSiteLink.href = meta.url;
      els.poolExtSiteLink.classList.remove("hidden");
    } else {
      els.poolExtSiteLink.classList.add("hidden");
    }
  }
}

function getStoredPairCode() {
  const fromUrl = new URLSearchParams(window.location.search).get("code");
  if (fromUrl && PAIR_CODE_REGEX.test(fromUrl.trim().toUpperCase())) {
    const clean = fromUrl.trim().toUpperCase();
    try {
      localStorage.setItem("arcxbt-pair-code", clean);
    } catch {
      // Ignore storage restriction
    }
    return clean;
  }
  try {
    const saved = localStorage.getItem("arcxbt-pair-code");
    if (saved && PAIR_CODE_REGEX.test(saved.trim().toUpperCase())) {
      return saved.trim().toUpperCase();
    }
  } catch {
    // Ignore storage restriction
  }
  return "";
}

async function fetchPairedNodeForDashboard() {
  const code = getStoredPairCode();
  if (!code) {
    latestPairedNode = null;
    renderExternalPoolCard();
    return;
  }
  try {
    const res = await fetch(`/api/node-status?code=${encodeURIComponent(code)}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      latestPairedNode = null;
    } else {
      latestPairedNode = await res.json();
    }
  } catch {
    latestPairedNode = null;
  }
  renderExternalPoolCard();
}

async function fetchStats() {
  const url = activeMinerFilter
    ? `/api/stats?miner=${encodeURIComponent(activeMinerFilter)}`
    : "/api/stats";
  try {
    const res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    renderStats(await res.json());
  } catch {
    els.modeBadge.className = "status-pill status-pill-red";
    els.modeBadgeText.textContent = t("pool_status_offline");
  }
  fetchPairedNodeForDashboard();
}

initLanguageMenu(() => {
  const currentTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  applyTheme(currentTheme);
  setConnectMode(selectedConnectMode);
  if (latestStatsData) renderStats(latestStatsData);
  else renderLaunchBanner();
  renderExternalPoolCard();
});

if (els.modeBtnPool) {
  els.modeBtnPool.addEventListener("click", () => setConnectMode("pool"));
}
if (els.modeBtnSolo) {
  els.modeBtnSolo.addEventListener("click", () => setConnectMode("solo"));
}
if (els.modeBtnCustom) {
  els.modeBtnCustom.addEventListener("click", () => setConnectMode("custom"));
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
if (els.inputCustomHost) {
  els.inputCustomHost.addEventListener("input", updateSetupCommand);
}
if (els.inputCustomPort) {
  els.inputCustomPort.addEventListener("input", updateSetupCommand);
}
if (els.inputCustomPubkey) {
  els.inputCustomPubkey.addEventListener("input", updateSetupCommand);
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
