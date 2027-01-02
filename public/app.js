import { validateMainnetAddress } from "./address.js";
import { initLanguageMenu, t } from "./i18n.js";
import { buildAiDiagnosticPrompt, buildAssistantUrls, showToast } from "./ai-handoff.js";
import { renderLaunchBanner } from "./launch-banner.js";

const INSTALLER_RELEASE_URL =
  "https://github.com/buildquietly11/arc-node-installer/releases/latest/download/install.sh";
const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const PAGE_SIZE = 10;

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
let minerSearchQuery = "";
let latestStatsData = null;
let latestPairedNode = null;
let selectedPoolTab = "overview";
let selectedPoolRange = "1h";
let workersPage = 1;
let blocksPage = 1;
let dismissedBlockHeight = null;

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
  // Unified Pool activity card
  poolTabOverview: document.getElementById("pool-tab-overview"),
  poolTabMiners: document.getElementById("pool-tab-miners"),
  poolTabBlocks: document.getElementById("pool-tab-blocks"),
  poolRangeWrap: document.getElementById("pool-range-wrap"),
  poolRange1h: document.getElementById("pool-range-1h"),
  poolRange6h: document.getElementById("pool-range-6h"),
  poolRange24h: document.getElementById("pool-range-24h"),
  poolRange14d: document.getElementById("pool-range-14d"),
  poolViewOverview: document.getElementById("pool-view-overview"),
  poolViewMiners: document.getElementById("pool-view-miners"),
  poolViewBlocks: document.getElementById("pool-view-blocks"),
  poolBlockWonStrip: document.getElementById("pool-block-won-strip"),
  poolBlockWonText: document.getElementById("pool-block-won-text"),
  jumpBlocksLink: document.getElementById("jump-blocks-link"),
  dismissBlockStrip: document.getElementById("dismiss-block-strip"),
  // Overview tab
  ovHashrate: document.getElementById("ov-hashrate"),
  ovHashrateSub: document.getElementById("ov-hashrate-sub"),
  ovSharesLabel: document.getElementById("ov-shares-label"),
  ovShares: document.getElementById("ov-shares"),
  ovSharesSub: document.getElementById("ov-shares-sub"),
  ovMiners: document.getElementById("ov-miners"),
  ovFeeSub: document.getElementById("ov-fee-sub"),
  ovTotalRewards: document.getElementById("ov-total-rewards"),
  ovBlocksSub: document.getElementById("ov-blocks-sub"),
  chartRangeLabel: document.getElementById("chart-range-label"),
  chartAvgVal: document.getElementById("chart-avg-val"),
  poolAreaSvg: document.getElementById("pool-area-svg"),
  poolChartTip: document.getElementById("pool-chart-tip"),
  // Active Miners tab
  workersSearchInput: document.getElementById("workers-search-input"),
  workersSearchClear: document.getElementById("workers-search-clear"),
  workersTbody: document.getElementById("workers-tbody"),
  workersSharesHeading: document.getElementById("workers-shares-heading"),
  workersPagination: document.getElementById("workers-pagination"),
  workersPageInfo: document.getElementById("workers-page-info"),
  workersPrevBtn: document.getElementById("workers-prev-btn"),
  workersNextBtn: document.getElementById("workers-next-btn"),
  // Recent Blocks tab
  pbTotalRewards: document.getElementById("pb-total-rewards"),
  pbTotalSub: document.getElementById("pb-total-sub"),
  pbMaturing: document.getElementById("pb-maturing"),
  pbMaturingSub: document.getElementById("pb-maturing-sub"),
  pbMatured: document.getElementById("pb-matured"),
  pbMaturedSub: document.getElementById("pb-matured-sub"),
  blocksTbody: document.getElementById("blocks-tbody"),
  blocksPagination: document.getElementById("blocks-pagination"),
  blocksPageInfo: document.getElementById("blocks-page-info"),
  blocksPrevBtn: document.getElementById("blocks-prev-btn"),
  blocksNextBtn: document.getElementById("blocks-next-btn"),
  poolExportCsvBtn: document.getElementById("pool-export-csv-btn"),
  // Connect your node (Arc Pool only)
  cmdPreviewBox: document.getElementById("cmd-preview-box"),
  toggleCmdPreviewBtn: document.getElementById("toggle-cmd-preview"),
  inputAddress: document.getElementById("input-address"),
  inputWorker: document.getElementById("input-worker"),
  addrValidation: document.getElementById("addr-validation"),
  generatedCmd: document.getElementById("generated-cmd"),
  copyCmdBtn: document.getElementById("copy-cmd-btn"),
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

function formatAgeShort(sec) {
  const s = Math.max(0, Math.floor(Number(sec || 0)));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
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

  const pool = latestStatsData?.pool || {};
  if (els.metricEndpoint) els.metricEndpoint.textContent = pool.datum_endpoint || "datum.arcxbt.com:23335";
  if (els.feeComparisonText) els.feeComparisonText.textContent = formatPoolFees(pool);

  const workerArg = worker ? ` --worker ${worker}` : "";
  els.generatedCmd.textContent = `curl -fsSL ${INSTALLER_RELEASE_URL} | bash -s -- --address ${addr}${workerArg}`;
  updatePoolAiHandoff();
}

function getPoolAiPromptText() {
  const endpoint = latestStatsData?.pool?.datum_endpoint || "datum.arcxbt.com:23335";
  const poolModeLabel = latestStatsData?.mode === "live" ? "pool live" : "pool preview";
  return buildAiDiagnosticPrompt({
    page: "Arc Mining Pool (/)",
    code: "unpaired",
    mode: "Arc Pool (DATUM launch-month 0%, then 1.00%)",
    nodeState: "not required for Arc Pool",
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

function renderPoolAreaChart(series, fallbackThs = 0) {
  if (!els.poolAreaSvg) return;
  const points = Array.isArray(series) && series.length >= 2
    ? series
    : Array.from({ length: 12 }, (_, idx) => ({
        ts: Math.floor(Date.now() / 1000) - (11 - idx) * 300,
        hashrate_ths_avg: Number(fallbackThs || 0),
      }));

  const vals = points.map((pt) => Math.max(0, Number(pt.hashrate_ths_avg || 0)));
  const maxVal = Math.max(1, ...vals) * 1.15;
  const minVal = Math.max(0, Math.min(...vals) * 0.85);
  const span = Math.max(0.5, maxVal - minVal);
  const coords = vals.map((v, i) => [
    (i / Math.max(1, vals.length - 1)) * 730,
    84 - ((v - minVal) / span) * 68,
    points[i],
  ]);
  const line = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L730,92 L0,92 Z`;
  const lastPt = coords[coords.length - 1];
  const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);

  if (els.chartRangeLabel) els.chartRangeLabel.textContent = `Pool Hashrate (${selectedPoolRange.toUpperCase()})`;
  if (els.chartAvgVal) els.chartAvgVal.textContent = `${avg.toFixed(2)} TH/s`;

  const winDots = coords
    .filter((p) => p[2]?.block_win)
    .map(
      (p) =>
        `<circle class="chart-win-dot" data-height="${Number(p[2].block_win.height)}" data-payout="${Number(p[2].block_win.payout_xbt || 0).toFixed(4)}" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.5" fill="#FF5700" stroke="#FFFFFF" stroke-width="1.8" style="cursor:pointer;" />`
    )
    .join("");

  els.poolAreaSvg.innerHTML = `
    <defs>
      <linearGradient id="arcPoolGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FF5700" stop-opacity="0.22" />
        <stop offset="100%" stop-color="#FF5700" stop-opacity="0.0" />
      </linearGradient>
    </defs>
    <path d="${area}" fill="url(#arcPoolGrad)" />
    <path d="${line}" fill="none" stroke="#FF5700" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    ${winDots}
    <circle cx="${lastPt[0].toFixed(1)}" cy="${lastPt[1].toFixed(1)}" r="4" fill="#168A56" stroke="#FFFFFF" stroke-width="1.8" />
  `;

  if (els.poolChartTip) {
    els.poolAreaSvg.querySelectorAll(".chart-win-dot").forEach((dot) => {
      dot.addEventListener("mouseenter", () => {
        els.poolChartTip.textContent = `Block #${Number(dot.dataset.height).toLocaleString()} · ${dot.dataset.payout} XBT`;
        els.poolChartTip.classList.remove("hidden");
      });
      dot.addEventListener("mouseleave", () => {
        els.poolChartTip.classList.add("hidden");
      });
    });
  }
}

function renderWorkersTable(allWorkers) {
  const query = minerSearchQuery.trim().toLowerCase();
  const filtered = query
    ? allWorkers.filter(
        (w) =>
          String(w.miner_address || "").toLowerCase().includes(query) ||
          String(w.worker_name || "").toLowerCase().includes(query)
      )
    : allWorkers;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (workersPage > totalPages) workersPage = totalPages;
  if (workersPage < 1) workersPage = 1;
  const start = (workersPage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  const usesWindowShare = allWorkers.some(
    (w) => w.valid_shares_10m == null && w.share_percent != null
  );
  if (els.workersSharesHeading) {
    els.workersSharesHeading.textContent = usesWindowShare ? t("th_window_share") : t("th_shares");
  }

  if (pageRows.length === 0) {
    els.workersTbody.innerHTML =
      `<tr><td colspan="5" class="empty-cell">${escapeHtml(query ? "No miners match your filter." : t("workers_empty"))}</td></tr>`;
  } else {
    els.workersTbody.innerHTML = pageRows
      .map((w) => {
        let shareCell = "—";
        if (w.valid_shares_10m != null) {
          shareCell = Number(w.valid_shares_10m).toLocaleString();
        } else if (w.share_percent != null) {
          shareCell = `${Number(w.share_percent).toFixed(1)}%`;
        }
        const pathPill =
          w.path === "hosted"
            ? ' <span class="pill-mini pill-amber">Arc-built</span>'
            : "";
        return `
          <tr>
            <td class="mono">${escapeHtml(w.worker_name)}${pathPill}</td>
            <td class="mono" title="${escapeHtml(w.miner_address)}">${escapeHtml(shortAddr(w.miner_address))}</td>
            <td class="mono">${Number(w.hashrate_ths || 0).toFixed(2)} TH/s</td>
            <td class="mono">${escapeHtml(shareCell)}</td>
            <td class="tabular">${escapeHtml(formatAge(w.last_share_ts))}</td>
          </tr>
        `;
      })
      .join("");
  }

  if (els.workersPagination) {
    const showPager = filtered.length > PAGE_SIZE;
    els.workersPagination.classList.toggle("hidden", !showPager);
    if (els.workersPageInfo) {
      els.workersPageInfo.textContent = `Page ${workersPage} of ${totalPages} · ${filtered.length} miner${filtered.length === 1 ? "" : "s"}`;
    }
    if (els.workersPrevBtn) els.workersPrevBtn.disabled = workersPage <= 1;
    if (els.workersNextBtn) els.workersNextBtn.disabled = workersPage >= totalPages;
  }
}

function renderBlocksTable(blocks) {
  const totalRewards = blocks.reduce((acc, b) => acc + Number(b.reward_xbt || 0), 0);
  const maturingBlocks = blocks.filter((b) => !b.matured_status);
  const maturedBlocks = blocks.filter((b) => b.matured_status);
  const maturingXbt = maturingBlocks.reduce((acc, b) => acc + Number(b.reward_xbt || 0), 0);
  const maturedXbt = maturedBlocks.reduce((acc, b) => acc + Number(b.reward_xbt || 0), 0);

  if (els.pbTotalRewards) els.pbTotalRewards.textContent = `${totalRewards.toFixed(4)} XBT`;
  if (els.pbTotalSub) els.pbTotalSub.textContent = `${blocks.length} block${blocks.length === 1 ? "" : "s"} found`;
  if (els.pbMaturing) els.pbMaturing.textContent = `${maturingXbt.toFixed(4)} XBT`;
  if (els.pbMaturingSub) els.pbMaturingSub.textContent = `${maturingBlocks.length} block${maturingBlocks.length === 1 ? "" : "s"} · < 25,920 confs`;
  if (els.pbMatured) els.pbMatured.textContent = `${maturedXbt.toFixed(4)} XBT`;
  if (els.pbMaturedSub) els.pbMaturedSub.textContent = `${maturedBlocks.length} block${maturedBlocks.length === 1 ? "" : "s"} · 25,920+ confs`;

  const totalPages = Math.max(1, Math.ceil(blocks.length / PAGE_SIZE));
  if (blocksPage > totalPages) blocksPage = totalPages;
  if (blocksPage < 1) blocksPage = 1;
  const start = (blocksPage - 1) * PAGE_SIZE;
  const pageRows = blocks.slice(start, start + PAGE_SIZE);

  if (pageRows.length === 0) {
    els.blocksTbody.innerHTML =
      `<tr><td colspan="4" class="empty-cell">${escapeHtml(t("blocks_empty"))}</td></tr>`;
  } else {
    els.blocksTbody.innerHTML = pageRows
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const badge = b.matured_status
          ? `<span class="pill-mini pill-green">${escapeHtml(t("status_spendable"))}</span>`
          : `<span class="pill-mini pill-amber">${escapeHtml(t("status_days_left", { days: Math.round(Number(b.estimated_days_until_mature || 0)) }))}</span>`;
        return `
          <tr>
            <td class="mono">#${Number(b.height).toLocaleString()}</td>
            <td class="mono">${Number(b.reward_xbt).toFixed(4)} XBT</td>
            <td>
              <div class="mini-maturity">
                <div class="slim-progress-track" style="flex:1;"><div class="slim-progress-fill" style="width:${pct.toFixed(1)}%;${b.matured_status ? "background:var(--status-healthy);" : ""}"></div></div>
                <span class="mono" style="font-size:12px;">${pct.toFixed(1)}%</span>
              </div>
            </td>
            <td>${badge}</td>
          </tr>
        `;
      })
      .join("");
  }

  if (els.blocksPagination) {
    const showPager = blocks.length > PAGE_SIZE;
    els.blocksPagination.classList.toggle("hidden", !showPager);
    if (els.blocksPageInfo) {
      els.blocksPageInfo.textContent = `Page ${blocksPage} of ${totalPages} · ${blocks.length} block${blocks.length === 1 ? "" : "s"}`;
    }
    if (els.blocksPrevBtn) els.blocksPrevBtn.disabled = blocksPage <= 1;
    if (els.blocksNextBtn) els.blocksNextBtn.disabled = blocksPage >= totalPages;
  }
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
  const workers = Array.isArray(data.workers) ? data.workers : [];
  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  const validShares = Number(pool.valid_shares_10m ?? workers.reduce((acc, w) => acc + Number(w.valid_shares_10m || 0), 0));
  const totalRewards = blocks.reduce((acc, b) => acc + Number(b.reward_xbt || 0), 0);

  els.metricHashrate.textContent = `${ths.toFixed(2)} TH/s`;
  els.metricWorkers.textContent = String(pool.active_workers ?? workers.length);
  els.metricBlocks.textContent = String(pool.blocks_mined ?? blocks.length);
  if (els.metricEndpoint) els.metricEndpoint.textContent = endpoint;
  if (els.feeComparisonText) els.feeComparisonText.textContent = formatPoolFees(pool);

  if (activeMinerFilter) {
    els.workersSub.textContent = t("workers_filtered", { addr: shortAddr(activeMinerFilter) });
    els.clearFilterBtn.classList.remove("hidden");
  } else {
    els.workersSub.textContent = "Live DATUM & hosted Stratum telemetry across Arc Mining Pool";
    els.clearFilterBtn.classList.add("hidden");
  }

  // Tab labels
  if (els.poolTabMiners) els.poolTabMiners.textContent = "Active Miners";
  if (els.poolTabBlocks) els.poolTabBlocks.textContent = "Recent Blocks";

  // Subtle latest block notice
  if (els.poolBlockWonStrip && els.poolBlockWonText) {
    const latestBlk = blocks[0];
    const ageSec = latestBlk?.timestamp ? Math.max(0, Math.floor(Date.now() / 1000 - Number(latestBlk.timestamp))) : null;
    if (latestBlk && dismissedBlockHeight !== Number(latestBlk.height)) {
      const reward = Number(latestBlk.reward_xbt || 0).toFixed(4);
      const ageLabel = ageSec != null ? `${formatAgeShort(ageSec)} ago · ` : "";
      els.poolBlockWonText.innerHTML = `Latest pool block <span class="mono tabular" style="color:var(--text-primary);font-weight:600;">#${Number(latestBlk.height).toLocaleString()}</span> · ${ageLabel}<span class="mono tabular">${reward} XBT</span>`;
      els.poolBlockWonStrip.classList.remove("hidden");
    } else {
      els.poolBlockWonStrip.classList.add("hidden");
    }
  }

  // Overview tab KPIs
  const rangeSeconds =
    selectedPoolRange === "14d"
      ? 14 * 86400
      : selectedPoolRange === "24h"
        ? 86400
        : selectedPoolRange === "6h"
          ? 21600
          : 3600;
  const nowSec = Math.floor(Date.now() / 1000);
  const workersWithTs = workers.filter((w) => Number(w.last_share_ts || 0) > 0);
  const activeMinersInWindow =
    workersWithTs.length > 0
      ? workersWithTs.filter((w) => nowSec - Number(w.last_share_ts) <= rangeSeconds).length
      : Number(pool.active_workers ?? workers.length);

  if (els.ovHashrate) els.ovHashrate.textContent = `${ths.toFixed(2)} TH/s`;
  if (els.ovHashrateSub) els.ovHashrateSub.textContent = `${selectedPoolRange.toUpperCase()} window · ${isLive ? "live" : "snapshot"}`;
  if (els.ovSharesLabel) els.ovSharesLabel.textContent = `Accepted Shares (${selectedPoolRange.toUpperCase()})`;
  if (els.ovShares) els.ovShares.textContent = validShares.toLocaleString();
  if (els.ovSharesSub) els.ovSharesSub.textContent = `${activeMinersInWindow} active worker${activeMinersInWindow === 1 ? "" : "s"}`;
  if (els.ovMiners) els.ovMiners.textContent = String(activeMinersInWindow);
  if (els.ovFeeSub) {
    const datumPct = Number(pool.datum_fee_percent ?? 0).toFixed(0);
    const hostedPct = Number(pool.hosted_stratum_fee_percent ?? 1).toFixed(0);
    els.ovFeeSub.textContent = `DATUM ${datumPct}% · Stratum ${hostedPct}%`;
  }
  if (els.ovTotalRewards) els.ovTotalRewards.textContent = `${totalRewards.toFixed(4)} XBT`;
  if (els.ovBlocksSub) els.ovBlocksSub.textContent = `${blocks.length} block${blocks.length === 1 ? "" : "s"} · ~180d maturity`;

  renderPoolAreaChart(data.hashrate_series, ths);
  renderWorkersTable(workers);
  renderBlocksTable(blocks);
}

function setPoolTab(tab) {
  selectedPoolTab = tab;
  const tabs = [
    [els.poolTabOverview, els.poolViewOverview, "overview"],
    [els.poolTabMiners, els.poolViewMiners, "miners"],
    [els.poolTabBlocks, els.poolViewBlocks, "blocks"],
  ];
  for (const [btn, view, key] of tabs) {
    if (btn) {
      btn.classList.toggle("is-active", tab === key);
      btn.setAttribute("aria-selected", String(tab === key));
    }
    if (view) view.classList.toggle("hidden", tab !== key);
  }
  if (els.poolRangeWrap) els.poolRangeWrap.classList.toggle("hidden", tab !== "overview");
}

function setPoolRange(range) {
  selectedPoolRange = range;
  const btns = [
    [els.poolRange1h, "1h"],
    [els.poolRange6h, "6h"],
    [els.poolRange24h, "24h"],
    [els.poolRange14d, "14d"],
  ];
  for (const [btn, key] of btns) {
    if (!btn) continue;
    btn.classList.toggle("is-active", range === key);
    btn.setAttribute("aria-selected", String(range === key));
  }
  if (range !== "14d") {
    fetchStats();
  } else if (latestStatsData) {
    renderStats(latestStatsData);
  }
}

function csvCell(val) {
  const s = String(val ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportPoolCsv() {
  const blocks = Array.isArray(latestStatsData?.blocks) ? latestStatsData.blocks : [];
  const spotRaw = Number(latestStatsData?.pool?.xbt_usd_spot);
  const spot = Number.isFinite(spotRaw) && spotRaw > 0 ? spotRaw.toFixed(2) : "175.00";
  const header = "utc_timestamp,block_height,payout_address_or_txid,xbt_amount,xbt_usd_spot,estimated_maturity_utc,mode";
  const rows = blocks.map((b) => {
    const ts = Number(b.timestamp || 0);
    const utcTs = ts > 0 ? new Date(ts * 1000).toISOString() : "";
    const estDays = Number(b.estimated_days_until_mature ?? 180);
    const matTs = ts > 0 ? new Date((ts + estDays * 86400) * 1000).toISOString() : "";
    const addrOrTx = b.payout_txid || b.miner_address || "";
    const amt = Number(b.reward_xbt || 0).toFixed(8);
    return [utcTs, b.height ?? "", addrOrTx, amt, spot, matTs, "arc_pool_tides"].map(csvCell).join(",");
  });
  const csvContent = [header, ...rows].join("\n") + "\n";
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `arcxbt-pool-blocks-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast("CSV report downloaded");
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
    if (els.poolExtHost) els.poolExtHost.textContent = t("ext_pool_solo_host");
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
    if (els.poolExtSiteLink) els.poolExtSiteLink.classList.add("hidden");
    return;
  }

  const meta = getExternalPoolMeta(gw);
  if (els.poolExtLabel) {
    els.poolExtLabel.textContent = gw.running
      ? t("ext_pool_connected", { name: meta.name })
      : t("ext_pool_configured", { name: meta.name });
  }
  if (els.poolExtHost) els.poolExtHost.textContent = meta.endpoint;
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
    latestPairedNode = res.ok ? await res.json() : null;
  } catch {
    latestPairedNode = null;
  }
  renderExternalPoolCard();
}

async function fetchStats() {
  const params = new URLSearchParams();
  if (activeMinerFilter) params.set("miner", activeMinerFilter);
  const apiRange = selectedPoolRange === "14d" ? "24h" : selectedPoolRange;
  params.set("range", apiRange);
  const url = `/api/stats?${params.toString()}`;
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
  if (latestStatsData) renderStats(latestStatsData);
  else renderLaunchBanner();
  renderExternalPoolCard();
});

try {
  applyTheme(localStorage.getItem("arcxbt-theme") === "dark" ? "dark" : "light");
} catch {
  applyTheme("light");
}

els.themeToggleBtn.addEventListener("click", () => {
  applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
});

els.refreshBtn.addEventListener("click", () => fetchStats());

if (els.poolTabOverview) els.poolTabOverview.addEventListener("click", () => setPoolTab("overview"));
if (els.poolTabMiners) els.poolTabMiners.addEventListener("click", () => setPoolTab("miners"));
if (els.poolTabBlocks) els.poolTabBlocks.addEventListener("click", () => setPoolTab("blocks"));
if (els.poolRange1h) els.poolRange1h.addEventListener("click", () => setPoolRange("1h"));
if (els.poolRange6h) els.poolRange6h.addEventListener("click", () => setPoolRange("6h"));
if (els.poolRange24h) els.poolRange24h.addEventListener("click", () => setPoolRange("24h"));
if (els.poolRange14d) els.poolRange14d.addEventListener("click", () => setPoolRange("14d"));

if (els.jumpBlocksLink) {
  els.jumpBlocksLink.addEventListener("click", (e) => {
    e.preventDefault();
    setPoolTab("blocks");
  });
}
if (els.dismissBlockStrip) {
  els.dismissBlockStrip.addEventListener("click", () => {
    const latestBlk = Array.isArray(latestStatsData?.blocks) ? latestStatsData.blocks[0] : null;
    if (latestBlk?.height != null) dismissedBlockHeight = Number(latestBlk.height);
    if (els.poolBlockWonStrip) els.poolBlockWonStrip.classList.add("hidden");
  });
}

if (els.workersSearchInput) {
  els.workersSearchInput.addEventListener("input", () => {
    minerSearchQuery = els.workersSearchInput.value;
    workersPage = 1;
    if (els.workersSearchClear) {
      els.workersSearchClear.classList.toggle("hidden", !minerSearchQuery.trim());
    }
    if (latestStatsData) renderWorkersTable(Array.isArray(latestStatsData.workers) ? latestStatsData.workers : []);
  });
}
if (els.workersSearchClear) {
  els.workersSearchClear.addEventListener("click", () => {
    minerSearchQuery = "";
    workersPage = 1;
    if (els.workersSearchInput) els.workersSearchInput.value = "";
    els.workersSearchClear.classList.add("hidden");
    if (latestStatsData) renderWorkersTable(Array.isArray(latestStatsData.workers) ? latestStatsData.workers : []);
  });
}
if (els.workersPrevBtn) {
  els.workersPrevBtn.addEventListener("click", () => {
    if (workersPage > 1) {
      workersPage -= 1;
      if (latestStatsData) renderWorkersTable(Array.isArray(latestStatsData.workers) ? latestStatsData.workers : []);
    }
  });
}
if (els.workersNextBtn) {
  els.workersNextBtn.addEventListener("click", () => {
    workersPage += 1;
    if (latestStatsData) renderWorkersTable(Array.isArray(latestStatsData.workers) ? latestStatsData.workers : []);
  });
}
if (els.blocksPrevBtn) {
  els.blocksPrevBtn.addEventListener("click", () => {
    if (blocksPage > 1) {
      blocksPage -= 1;
      if (latestStatsData) renderBlocksTable(Array.isArray(latestStatsData.blocks) ? latestStatsData.blocks : []);
    }
  });
}
if (els.blocksNextBtn) {
  els.blocksNextBtn.addEventListener("click", () => {
    blocksPage += 1;
    if (latestStatsData) renderBlocksTable(Array.isArray(latestStatsData.blocks) ? latestStatsData.blocks : []);
  });
}
if (els.poolExportCsvBtn) {
  els.poolExportCsvBtn.addEventListener("click", exportPoolCsv);
}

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
    workersPage = 1;
    fetchStats();
    return;
  }

  els.lookupHint.textContent = t("pool_lookup_error");
  els.lookupHint.classList.remove("hidden");
});

els.clearFilterBtn.addEventListener("click", () => {
  activeMinerFilter = "";
  els.lookupInput.value = "";
  workersPage = 1;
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

if (els.toggleCmdPreviewBtn && els.cmdPreviewBox) {
  els.toggleCmdPreviewBtn.addEventListener("click", () => {
    const isHidden = els.cmdPreviewBox.classList.toggle("hidden");
    els.toggleCmdPreviewBtn.setAttribute("aria-expanded", String(!isHidden));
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
