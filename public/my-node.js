import { renderQrSvg } from "./qr.js";
import { initLanguageMenu, t } from "./i18n.js";
import { buildAiDiagnosticPrompt, buildAssistantUrls, showToast } from "./ai-handoff.js";
import { renderLaunchBanner } from "./launch-banner.js";
import {
  computeHeroReadinessState,
  computeMiningActivityState,
  detectTunnelMismatch,
} from "./my-node-state.js";

const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const POLL_INTERVAL_MS = 12000;
const SOLO_SHARE_STALE_SEC = 180;
const MAX_TIP_AGE_SEC = 7200;

let activeCode = "";
let latestStatus = null;
let latestPoolStats = null;
let latestHashIndex = null;
let fullWorkerValue = "";
let fullHostValue = "";
let fullPortValue = "23334";
let hostIsLocalOnly = true;
let selectedNodeMode = "pool";
let selectedActivityWindow = "14d";
let userPickedNodeMode = false;
let copyNoticeTimer = null;
let pollTimer = null;
let safeToRentState = {
  allPass: false,
  gate1: false,
  gate2: false,
  gate3: false,
  summary: "Checking Safe-to-Rent gates...",
};
let stratumProbeState = {
  key: "",
  checking: false,
  reachable: false,
  tcp_connected: false,
  stratum_handshake: false,
  latency_ms: null,
  reason: "",
};

const els = {
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  pairEmptyState: document.getElementById("pair-empty-state"),
  pairForm: document.getElementById("pair-form"),
  pairCodeInput: document.getElementById("pair-code-input"),
  pairError: document.getElementById("pair-error"),
  pairedHeader: document.getElementById("paired-header"),
  pairedContent: document.getElementById("paired-content"),
  overallPill: document.getElementById("overall-pill"),
  overallPillText: document.getElementById("overall-pill-text"),
  switchCodeBtn: document.getElementById("switch-code-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  nodeHeadline: document.getElementById("node-headline"),
  nodeSubline: document.getElementById("node-subline"),
  staleNote: document.getElementById("stale-note"),
  staleNoteText: document.getElementById("stale-note-text"),
  externalPoolBanner: document.getElementById("external-pool-banner"),
  externalPoolLabel: document.getElementById("external-pool-label"),
  externalPoolHost: document.getElementById("external-pool-host"),
  externalPoolDesc: document.getElementById("external-pool-desc"),
  externalPoolLink: document.getElementById("external-pool-link"),
  metaWorker: document.getElementById("meta-worker"),
  metaAddress: document.getElementById("meta-address"),
  metaUpdated: document.getElementById("meta-updated"),
  metaPoolLink: document.getElementById("meta-pool-link"),
  checklistCount: document.getElementById("checklist-count"),
  // Step 1
  light1: document.getElementById("light-1"),
  light1Badge: document.getElementById("light-1-badge"),
  light1Status: document.getElementById("light-1-status"),
  l1ProgressWrap: document.getElementById("l1-progress-wrap"),
  l1ProgressFill: document.getElementById("l1-progress-fill"),
  l1Height: document.getElementById("l1-height"),
  l1Version: document.getElementById("l1-version"),
  l1StoppedBox: document.getElementById("l1-stopped-box"),
  copyRestartKnots: document.getElementById("copy-restart-knots"),
  // Step 2
  light2: document.getElementById("light-2"),
  light2Badge: document.getElementById("light-2-badge"),
  light2Status: document.getElementById("light-2-status"),
  l2Version: document.getElementById("l2-version"),
  l2Fee: document.getElementById("l2-fee"),
  l2StoppedBox: document.getElementById("l2-stopped-box"),
  copyRestartGw: document.getElementById("copy-restart-gw"),
  // Step 3 + Safe-to-Rent
  light3: document.getElementById("light-3"),
  light3Badge: document.getElementById("light-3-badge"),
  light3Status: document.getElementById("light-3-status"),
  nodeModePool: document.getElementById("node-mode-pool"),
  nodeModeSolo: document.getElementById("node-mode-solo"),
  nodeModeCustom: document.getElementById("node-mode-custom"),
  nodeModeSummary: document.getElementById("node-mode-summary"),
  nodeModeSwitchStrip: document.getElementById("node-mode-switch-strip"),
  nodeModeSwitchLabel: document.getElementById("node-mode-switch-label"),
  nodeModeSwitchCmd: document.getElementById("node-mode-switch-cmd"),
  copyModeSwitchBtn: document.getElementById("copy-mode-switch-btn"),
  nodeCustomPoolPanel: document.getElementById("node-custom-pool-panel"),
  nodeCustomHost: document.getElementById("node-custom-host"),
  nodeCustomPort: document.getElementById("node-custom-port"),
  nodeCustomPubkey: document.getElementById("node-custom-pubkey"),
  nodeCustomUrl: document.getElementById("node-custom-url"),
  copySwitchPoolBtn: document.getElementById("copy-switch-pool-btn"),
  nodeCustomValidation: document.getElementById("node-custom-validation"),
  safeRentBanner: document.getElementById("safe-rent-banner"),
  safeRentTitle: document.getElementById("safe-rent-title"),
  safeRentDetail: document.getElementById("safe-rent-detail"),
  probeStratumBtn: document.getElementById("probe-stratum-btn"),
  gateSync: document.getElementById("gate-sync"),
  gateTemplates: document.getElementById("gate-templates"),
  gateStratum: document.getElementById("gate-stratum"),
  l3Host: document.getElementById("l3-host"),
  l3HostBadge: document.getElementById("l3-host-badge"),
  l3LocalGuardrail: document.getElementById("l3-local-guardrail"),
  l3LocalTooltip: document.getElementById("l3-local-tooltip"),
  l3CopyNotice: document.getElementById("l3-copy-notice"),
  l3Port: document.getElementById("l3-port"),
  l3Worker: document.getElementById("l3-worker"),
  l3Password: document.getElementById("l3-password"),
  copyL3Host: document.getElementById("copy-l3-host"),
  copyL3Port: document.getElementById("copy-l3-port"),
  copyL3Worker: document.getElementById("copy-l3-worker"),
  copyL3Password: document.getElementById("copy-l3-password"),
  showOrderQrBtn: document.getElementById("show-order-qr-btn"),
  l3RentalTip: document.getElementById("l3-rental-tip"),
  // AI Handoff
  aiChatgptLink: document.getElementById("ai-chatgpt-link"),
  aiClaudeLink: document.getElementById("ai-claude-link"),
  aiCopyPromptBtn: document.getElementById("ai-copy-prompt-btn"),
  // Step 4
  light4: document.getElementById("light-4"),
  light4Badge: document.getElementById("light-4-badge"),
  light4Status: document.getElementById("light-4-status"),
  l4Stages: document.getElementById("l4-stages"),
  l4StageHandshake: document.getElementById("l4-stage-handshake"),
  l4StageJob: document.getElementById("l4-stage-job"),
  l4StageShares: document.getElementById("l4-stage-shares"),
  windowBtn24h: document.getElementById("window-btn-24h"),
  windowBtn14d: document.getElementById("window-btn-14d"),
  l4Hashrate: document.getElementById("l4-hashrate"),
  l4HashrateSub: document.getElementById("l4-hashrate-sub"),
  l4SharesLabel: document.getElementById("l4-shares-label"),
  l4Shares: document.getElementById("l4-shares"),
  l4SharesSub: document.getElementById("l4-shares-sub"),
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
  return `${addr.slice(0, 8)}...${addr.slice(-6)}`;
}

function formatAgeSeconds(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s < 15) return t("time_just_now");
  if (s < 60) return t("time_sec_ago", { n: s });
  if (s < 3600) return t("time_min_ago", { n: Math.floor(s / 60) });
  return t("time_hr_ago", { n: Math.floor(s / 3600) });
}

async function copyWithFeedback(button, text) {
  if (!text || text === "--") return;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = t("btn_copied");
    button.classList.add("is-copied");
    setTimeout(() => {
      button.textContent = t("btn_copy");
      button.classList.remove("is-copied");
    }, 1800);
  } catch {
    button.textContent = t("btn_failed");
    setTimeout(() => {
      button.textContent = t("btn_copy");
    }, 1800);
  }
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

function setRowState(rowEl, badgeEl, state, label) {
  rowEl.dataset.state = state;
  badgeEl.textContent = label;
}

function setOverallPill(state, text) {
  els.overallPill.className = `status-pill status-pill-${state}`;
  els.overallPillText.textContent = text;
}

function showPairingForm(errorMsg = "") {
  els.pairedHeader.classList.add("hidden");
  els.pairedContent.classList.add("hidden");
  els.pairEmptyState.classList.remove("hidden");
  if (errorMsg) {
    els.pairError.textContent = errorMsg;
    els.pairError.classList.remove("hidden");
  } else {
    els.pairError.classList.add("hidden");
    els.pairError.textContent = "";
  }
}

function updateChecklistCount() {
  const rows = [els.light1, els.light2, els.light3, els.light4];
  const ready = rows.filter((r) => r.dataset.state === "green").length;
  els.checklistCount.textContent = t("checklist_count", { ready });
}

const KNOWN_EXTERNAL_POOLS = {
  "datum.lazarus-xbt.xyz": { name: "Lazarus Pool", url: "https://pool.lazarus-xbt.xyz" },
};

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

function renderNodeStatus(data) {
  latestStatus = data;
  try {
    if (data.pair_code && PAIR_CODE_REGEX.test(data.pair_code)) {
      localStorage.setItem("arcxbt-pair-code", data.pair_code);
    }
  } catch {
    // Ignore storage restriction
  }
  els.pairEmptyState.classList.add("hidden");
  els.pairError.classList.add("hidden");
  els.pairedHeader.classList.remove("hidden");
  els.pairedContent.classList.remove("hidden");

  els.switchCodeBtn.textContent = data.pair_code;
  els.metaWorker.textContent = data.worker_name || t("my_default_device");
  els.metaAddress.textContent = shortAddr(data.miner_address);
  els.metaAddress.title = data.miner_address;
  els.metaUpdated.textContent = formatAgeSeconds(data.age_seconds);
  els.metaPoolLink.href = `/?miner=${encodeURIComponent(data.miner_address)}&code=${encodeURIComponent(data.pair_code)}`;

  if (data.stale) {
    els.staleNoteText.textContent = t("my_stale_note", { age: formatAgeSeconds(data.age_seconds) });
    els.staleNote.classList.remove("hidden");
  } else {
    els.staleNote.classList.add("hidden");
  }

  // External / third-party pool confirmation banner (non-gatekeeping)
  const gw = data.gateway || {};
  const isSolo = gw.pool_mode === "solo";
  const extPool = isExternalPool(gw);
  if (els.externalPoolBanner) {
    if (extPool && !data.stale) {
      const meta = getExternalPoolMeta(gw);
      els.externalPoolBanner.classList.remove("hidden");
      if (els.externalPoolLabel) {
        els.externalPoolLabel.textContent = gw.running
          ? t("ext_pool_connected", { name: meta.name })
          : t("ext_pool_configured", { name: meta.name });
      }
      if (els.externalPoolHost) {
        els.externalPoolHost.textContent = meta.endpoint;
      }
      if (els.externalPoolDesc) {
        els.externalPoolDesc.textContent = t("ext_pool_desc_node");
      }
      if (els.externalPoolLink) {
        if (meta.url) {
          els.externalPoolLink.href = meta.url;
          els.externalPoolLink.classList.remove("hidden");
        } else {
          els.externalPoolLink.classList.add("hidden");
        }
      }
    } else {
      els.externalPoolBanner.classList.add("hidden");
    }
  }

  // Step 1: Bitcoin Node
  const node = data.node || {};
  const pct = Math.min(100, Math.max(0, Number(node.progress_pct || 0)));
  els.l1Height.textContent = node.tip_height ? `#${Number(node.tip_height).toLocaleString()}` : "--";
  els.l1Version.textContent = node.knots_version || "29.4.3+";
  els.l1ProgressFill.style.width = `${pct}%`;

  if (!node.running) {
    setRowState(els.light1, els.light1Badge, "red", t("step1_paused_badge"));
    els.light1Status.textContent = t("step1_paused_desc");
    els.l1ProgressWrap.classList.add("hidden");
    els.l1StoppedBox.classList.remove("hidden");
  } else if (node.synced) {
    setRowState(els.light1, els.light1Badge, "green", t("step1_synced_badge"));
    els.light1Status.textContent = t("step1_synced_desc", {
      height: Number(node.tip_height || 0).toLocaleString(),
    });
    els.l1ProgressWrap.classList.add("hidden");
    els.l1StoppedBox.classList.add("hidden");
  } else {
    setRowState(els.light1, els.light1Badge, "amber", `${pct.toFixed(1)}%`);
    els.light1Status.textContent = t("step1_syncing_desc");
    els.l1ProgressWrap.classList.remove("hidden");
    els.l1StoppedBox.classList.add("hidden");
  }

  // Step 2: Mining Gateway
  els.l2Version.textContent = `ratum-gateway ${gw.ratum_version || "0.1.74"}`;
  els.l2Fee.textContent = isSolo
    ? t("mode_solo_fee")
    : extPool
      ? t("ext_pool_fee_label")
      : latestPoolStats?.pool
        ? formatPoolFees(latestPoolStats.pool)
        : t("mode_pool_fee");

  if (!gw.running) {
    setRowState(els.light2, els.light2Badge, "red", t("step2_offline_badge"));
    els.light2Status.textContent = t("step2_offline_desc");
    els.l2StoppedBox.classList.remove("hidden");
  } else if (gw.pool_connected) {
    setRowState(els.light2, els.light2Badge, "green", t("step2_connected_badge"));
    if (isSolo) {
      els.light2Status.textContent = t("step2_connected_solo");
    } else if (extPool) {
      const meta = getExternalPoolMeta(gw);
      els.light2Status.textContent = t("step2_connected_ext", { endpoint: meta.endpoint });
    } else {
      els.light2Status.textContent = t("step2_connected_pool");
    }
    els.l2StoppedBox.classList.add("hidden");
  } else {
    setRowState(els.light2, els.light2Badge, "amber", t("step2_connecting_badge"));
    els.light2Status.textContent = t("step2_connecting_desc");
    els.l2StoppedBox.classList.add("hidden");
  }

  // Step 3: Ready for Hash
  if (!userPickedNodeMode) {
    selectedNodeMode = isSolo ? "solo" : extPool ? "custom" : "pool";
  }
  applyNodeModeUi();

  const stratum = data.stratum || {};
  if (stratum.ready && (stratum.public_host || stratum.reachability === "lan" || stratum.reachability === "local")) {
    setRowState(els.light3, els.light3Badge, "green", t("step3_ready_badge"));
    els.light3Status.textContent = t("step3_ready_desc");
  } else if (gw.running) {
    setRowState(els.light3, els.light3Badge, "amber", t("step3_starting_badge"));
    els.light3Status.textContent = t("step3_starting_desc");
  } else {
    setRowState(els.light3, els.light3Badge, "red", t("step3_not_ready_badge"));
    els.light3Status.textContent = t("step3_not_ready_desc");
  }

  // When heartbeat is stale (>90s without update), never show green Ready/Synced/Connected
  if (data.stale) {
    const staleAge = formatAgeSeconds(data.age_seconds);
    const offlineLabel = t("status_offline");
    setRowState(els.light1, els.light1Badge, "amber", offlineLabel);
    els.light1Status.textContent = t("step1_offline_desc", {
      age: staleAge,
      height: Number(node.tip_height || 0).toLocaleString(),
    });
    setRowState(els.light2, els.light2Badge, "amber", offlineLabel);
    els.light2Status.textContent = t("step2_offline_heartbeat", { age: staleAge });
    setRowState(els.light3, els.light3Badge, "amber", offlineLabel);
    els.light3Status.textContent = t("step3_offline_desc");
    setOverallPill("amber", offlineLabel);
    els.nodeHeadline.textContent = t("hero_title_offline");
    els.nodeSubline.textContent = t("hero_sub_offline", { age: staleAge });
    updateChecklistCount();
    return;
  }

  // Overall Hero Summary
  updateHeroSummary();
  updateChecklistCount();
}

function updateHeroSummary() {
  if (!latestStatus) return;
  const node = latestStatus.node || {};
  const isSolo = latestStatus.gateway?.pool_mode === "solo";
  const pct = Number(node.progress_pct || 0);
  const activityState = computeMiningActivityState({
    nodeData: latestStatus,
    poolStats: latestPoolStats,
    staleThresholdSec: SOLO_SHARE_STALE_SEC,
  });
  const hero = computeHeroReadinessState({
    nodeData: latestStatus,
    activityState,
    safeToRent: safeToRentState,
    selectedNodeMode,
  });

  if (hero.kind === "offline") {
    const staleAge = formatAgeSeconds(latestStatus.age_seconds);
    const offlineLabel = t("status_offline");
    setOverallPill("amber", offlineLabel);
    els.nodeHeadline.textContent = t("hero_title_offline");
    els.nodeSubline.textContent = t("hero_sub_offline", { age: staleAge });
  } else if (hero.kind === "attention") {
    setOverallPill("red", t("hero_pill_attention"));
    els.nodeHeadline.textContent = t("hero_title_attention");
    els.nodeSubline.textContent = t("hero_sub_attention");
  } else if (hero.kind === "syncing") {
    setOverallPill("amber", t("hero_pill_syncing", { pct: pct.toFixed(1) }));
    els.nodeHeadline.textContent = t("hero_title_connected");
    els.nodeSubline.textContent = t("hero_sub_syncing");
  } else if (hero.kind === "stale_rig") {
    setOverallPill("amber", t("stage_stale"));
    els.nodeHeadline.textContent = "Rig disconnected";
    els.nodeSubline.textContent = activityState.shareAge != null
      ? `No new shares for ${formatAgeSeconds(activityState.shareAge)}. Waiting for rig to reconnect.`
      : "No recent shares. Waiting for rig to reconnect.";
  } else if (hero.kind === "mining") {
    setOverallPill("green", t("hero_pill_active"));
    els.nodeHeadline.textContent = t("hero_title_mining");
    els.nodeSubline.textContent = t(isSolo ? "hero_sub_mining_solo" : "hero_sub_mining");
  } else if (hero.kind === "local_only_or_unverified") {
    const mismatch = detectTunnelMismatch({
      hostIsLocalOnly,
      stratum: latestStatus.stratum,
      services: latestStatus.services,
    });
    setOverallPill("amber", hostIsLocalOnly ? "Local ready" : mismatch ? "Tunnel mismatch" : "Unverified");
    els.nodeHeadline.textContent = hostIsLocalOnly
      ? "Local node ready"
      : mismatch
        ? "Tunnel disconnected"
        : "Verify external connection";
    els.nodeSubline.textContent = hostIsLocalOnly
      ? "Node and gateway are healthy locally. Start a public tunnel (e.g. ngrok) before renting remote hash."
      : mismatch
        ? "Public host is configured, but the tunnel is stopped. Restart ngrok or run arc-node set-tunnel."
        : "Click Test Connection below to verify external Stratum reachability before renting hash.";
  } else {
    setOverallPill("green", t("hero_pill_ready"));
    els.nodeHeadline.textContent = t("hero_title_ready");
    els.nodeSubline.textContent = t("hero_sub_ready");
  }
}

function renderRollingActivityStats(nodeData, poolShares = 0) {
  const is14d = selectedActivityWindow === "14d";
  if (els.windowBtn24h) {
    els.windowBtn24h.classList.toggle("is-active", !is14d);
    els.windowBtn24h.setAttribute("aria-selected", String(!is14d));
  }
  if (els.windowBtn14d) {
    els.windowBtn14d.classList.toggle("is-active", is14d);
    els.windowBtn14d.setAttribute("aria-selected", String(is14d));
  }
  if (els.l4SharesLabel) {
    els.l4SharesLabel.textContent = is14d
      ? t("stat_valid_shares_14d")
      : t("stat_valid_shares_24h");
  }

  const mining = nodeData?.mining || {};
  const sessionShares = nodeData?.stale
    ? 0
    : Number(mining.session_shares ?? mining.accepted_shares_total ?? 0);
  const rollingShares = is14d
    ? Number(mining.rolling_14d_shares ?? sessionShares)
    : Number(mining.rolling_24h_shares ?? sessionShares);
  const peakThs = is14d
    ? Number(mining.rolling_14d_peak_ths || 0)
    : Number(mining.rolling_24h_peak_ths || 0);

  const displayShares = Math.max(rollingShares, sessionShares, Number(poolShares || 0));
  els.l4Shares.textContent = displayShares.toLocaleString();

  if (els.l4SharesSub) {
    if (sessionShares > 0 && displayShares > sessionShares) {
      els.l4SharesSub.textContent = t("stat_this_session", { n: sessionShares.toLocaleString() });
      els.l4SharesSub.classList.remove("hidden");
    } else {
      els.l4SharesSub.textContent = "";
      els.l4SharesSub.classList.add("hidden");
    }
  }

  if (els.l4HashrateSub) {
    if (peakThs > 0) {
      els.l4HashrateSub.textContent = t("stat_peak_ths", { ths: peakThs.toFixed(2) });
      els.l4HashrateSub.classList.remove("hidden");
    } else {
      els.l4HashrateSub.textContent = "";
      els.l4HashrateSub.classList.add("hidden");
    }
  }
}

function renderLight4(nodeData, poolStats) {
  if (nodeData?.stale) {
    els.l4Hashrate.textContent = "0.00 TH/s";
    renderRollingActivityStats(nodeData, 0);
    if (els.l4Stages) els.l4Stages.classList.add("hidden");
    setRowState(els.light4, els.light4Badge, "amber", t("status_offline"));
    els.light4Status.textContent = t("step4_offline_desc", { age: formatAgeSeconds(nodeData.age_seconds) });
    updateChecklistCount();
    return;
  }

  const activity = computeMiningActivityState({
    nodeData,
    poolStats,
    staleThresholdSec: SOLO_SHARE_STALE_SEC,
  });
  const {
    isSoloNode,
    poolThs,
    poolShares,
    soloThs,
    effectiveSoloThs,
    soloAccepted,
    soloRejected,
    shareAge,
    isSoloStale,
    hasSoloActive,
    hasHandshake,
    hasJob,
    displayThs,
  } = activity;

  els.l4Hashrate.textContent = `${displayThs.toFixed(2)} TH/s`;
  renderRollingActivityStats(nodeData, poolShares);

  // Show Connected -> Job Ready -> Hashing Live (Solo) or Shares Flowing (Pool)
  if (els.l4Stages) {
    const showStages = hasHandshake || hasJob || hasSoloActive || isSoloStale;
    const finalLabel = isSoloNode ? t("stage_hashing_live") : t("stage_shares_flowing");
    els.l4Stages.classList.toggle("hidden", !showStages);
    if (els.l4StageHandshake) {
      els.l4StageHandshake.className = `l4-stage${hasHandshake ? " is-done" : ""}`;
      els.l4StageHandshake.textContent = hasHandshake
        ? `✓ ${t("stage_connected")}`
        : t("stage_connected");
    }
    if (els.l4StageJob) {
      els.l4StageJob.className = `l4-stage${hasJob ? " is-done" : ""}`;
      els.l4StageJob.textContent = hasJob ? `✓ ${t("stage_job_ready")}` : t("stage_job_ready");
    }
    if (els.l4StageShares) {
      const isFlowing = (hasSoloActive && (displayThs > 0 || soloAccepted > 0)) || poolShares > 0;
      const shareCls = isSoloStale ? " is-stale" : isFlowing ? " is-done" : "";
      els.l4StageShares.className = `l4-stage${shareCls}`;
      els.l4StageShares.textContent = isSoloStale
        ? t("stage_stale")
        : isFlowing
          ? `✓ ${finalLabel}`
          : finalLabel;
    }
  }

  if (isSoloStale) {
    setRowState(els.light4, els.light4Badge, "amber", t("stage_stale"));
    els.light4Status.textContent = `No new shares for ${formatAgeSeconds(shareAge)} · Waiting for rig to reconnect.`;
  } else if (hasSoloActive && (displayThs > 0 || soloAccepted > 0)) {
    setRowState(els.light4, els.light4Badge, "green", t("step4_active_badge"));
    const rejPart = soloRejected > 0 ? ` (${soloRejected} stale)` : "";
    const sharesPart =
      soloAccepted > 0
        ? ` · ${soloAccepted.toLocaleString()} shares accepted${rejPart}`
        : ` · ${t("stage_hashing_live")}`;
    const thsPrefix = soloThs === 0 && effectiveSoloThs > 0 ? "~" : "";
    els.light4Status.textContent = `${t("stage_connected")} · ${thsPrefix}${displayThs.toFixed(2)} TH/s${sharesPart}`;
  } else if (poolShares > 0 || poolThs > 0) {
    setRowState(els.light4, els.light4Badge, "green", t("step4_active_badge"));
    els.light4Status.textContent = t("step4_active_desc", {
      ths: poolThs.toFixed(2),
      shares: poolShares,
    });
  } else if (hasJob) {
    setRowState(els.light4, els.light4Badge, "amber", t("step3_ready_badge"));
    els.light4Status.textContent = t("step4_templates_desc");
  } else if (hasHandshake) {
    setRowState(els.light4, els.light4Badge, "amber", t("step4_handshake_badge"));
    els.light4Status.textContent = t("step4_handshake_desc");
  } else {
    setRowState(els.light4, els.light4Badge, "amber", t("step4_waiting_badge"));
    els.light4Status.textContent =
      soloAccepted > 0
        ? t("step4_waiting_session", { shares: soloAccepted.toLocaleString() })
        : t("step4_waiting_desc");
  }

  updateHeroSummary();
  updateChecklistCount();
}

function renderPoolStats(stats) {
  latestPoolStats = stats;
  renderLaunchBanner(stats?.pool || {});
  const blocks = Array.isArray(stats?.blocks) ? stats.blocks : [];

  renderLight4(latestStatus, stats);

  if (blocks.length > 0) {
    els.l4BlocksWrap.classList.remove("hidden");
    els.l4BlocksTbody.innerHTML = blocks
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const badge = b.matured_status
          ? `<span class="pill-mini pill-green">${escapeHtml(t("status_spendable"))}</span>`
          : `<span class="pill-mini pill-amber">${escapeHtml(t("status_days_left", { days: b.estimated_days_until_mature }))}</span>`;
        return `
          <tr>
            <td class="mono">#${Number(b.height).toLocaleString()}</td>
            <td class="mono">${Number(b.reward_xbt).toFixed(4)} XBT</td>
            <td class="mono">${pct.toFixed(1)}%</td>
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

async function runStratumProbe(host, port, force = false) {
  const cleanHost = String(host || "").trim();
  const cleanPort = Number.parseInt(String(port || ""), 10);
  if (!cleanHost || isLocalOrPrivateHost(cleanHost) || !Number.isInteger(cleanPort) || cleanPort < 1) {
    return;
  }
  const key = `${cleanHost}:${cleanPort}`;
  if (!force && stratumProbeState.key === key) {
    return;
  }
  stratumProbeState = {
    key,
    checking: true,
    reachable: false,
    tcp_connected: false,
    stratum_handshake: false,
    latency_ms: null,
    reason: "checking",
  };
  evaluateSafeToRent();

  try {
    const res = await fetch(
      `/api/probe-stratum?host=${encodeURIComponent(cleanHost)}&port=${encodeURIComponent(String(cleanPort))}`,
      { headers: { Accept: "application/json" } }
    );
    const data = await res.json();
    if (stratumProbeState.key !== key) return;
    stratumProbeState = {
      key,
      checking: false,
      reachable: Boolean(data.reachable),
      tcp_connected: Boolean(data.tcp_connected),
      stratum_handshake: Boolean(data.stratum_handshake),
      latency_ms: Number.isFinite(Number(data.latency_ms)) ? Number(data.latency_ms) : null,
      reason: data.reason || data.error || "",
    };
  } catch {
    if (stratumProbeState.key !== key) return;
    stratumProbeState = {
      key,
      checking: false,
      reachable: false,
      tcp_connected: false,
      stratum_handshake: false,
      latency_ms: null,
      reason: "probe_network_error",
    };
  }
  evaluateSafeToRent();
}

function evaluateSafeToRent() {
  if (!latestStatus || !els.safeRentBanner) return;
  const isSoloTab = selectedNodeMode === "solo" || selectedNodeMode === "custom";
  const node = latestStatus.node || {};
  const gw = latestStatus.gateway || {};
  const pct = Number(node.progress_pct || 0);
  const tipAge = node.tip_age_sec != null ? Number(node.tip_age_sec) : null;

  // Gate 1: Sync complete (initialblockdownload === false, fresh tip)
  let gate1Pass = true;
  let gate1Fail = "";
  if (isSoloTab) {
    if (!node.running) {
      gate1Pass = false;
      gate1Fail = "Gate 1: Bitcoin Knots is offline.";
    } else if (!node.synced) {
      gate1Pass = false;
      gate1Fail = `Gate 1: Node still syncing (${pct.toFixed(1)}%). Wait for 100% synced.`;
    } else if (latestStatus.stale) {
      gate1Pass = false;
      gate1Fail = "Gate 1: Node telemetry is stale (check background watch service).";
    } else if (tipAge != null && tipAge > MAX_TIP_AGE_SEC) {
      gate1Pass = false;
      gate1Fail = `Gate 1: Chain tip is stale (${formatAgeSeconds(tipAge)}).`;
    }
  }

  // Gate 2: Gateway actively serving templates
  let gate2Pass = true;
  let gate2Fail = "";
  if (isSoloTab) {
    const serving = gw.serving_templates ?? (gw.running && node.synced);
    if (!gw.running) {
      gate2Pass = false;
      gate2Fail = "Gate 2: ratum-gateway is offline.";
    } else if (!serving) {
      gate2Pass = false;
      gate2Fail = "Gate 2: Gateway is not serving live block templates yet.";
    }
  }

  // Gate 3: Server-verified external Stratum/TCP handshake
  const activePort = fullPortValue;
  const probeKey = `${fullHostValue}:${activePort}`;
  let gate3Pass = false;
  let gate3Fail = "";
  let gate3Checking = false;
  const tunnelMismatch = detectTunnelMismatch({
    hostIsLocalOnly,
    stratum: latestStatus.stratum,
    services: latestStatus.services,
  });

  if (hostIsLocalOnly) {
    gate3Pass = false;
    gate3Fail = "Gate 3: Local/private host cannot be reached by MiningRigRentals.";
  } else if (tunnelMismatch) {
    gate3Pass = false;
    gate3Fail = `Gate 3: Tunnel mismatch — ${fullHostValue}:${activePort} is advertised, but the tunnel service is stopped.`;
  } else if (stratumProbeState.checking && stratumProbeState.key === probeKey) {
    gate3Checking = true;
    gate3Fail = "Gate 3: Probing external Stratum/TCP handshake...";
  } else if (
    stratumProbeState.key === probeKey &&
    stratumProbeState.tcp_connected &&
    stratumProbeState.stratum_handshake
  ) {
    gate3Pass = true;
  } else if (stratumProbeState.key === probeKey && stratumProbeState.tcp_connected) {
    gate3Pass = false;
    gate3Fail = `Gate 3: TCP port open, but Stratum handshake did not reply (${stratumProbeState.reason || "timeout"}).`;
  } else if (stratumProbeState.key === probeKey) {
    gate3Pass = false;
    gate3Fail = `Gate 3: External Stratum handshake failed (${stratumProbeState.reason || "unreachable"}). Check tunnel or port forward.`;
  } else {
    gate3Pass = false;
    gate3Fail = "Gate 3: Click Test Connection to verify external Stratum reachability.";
  }

  const allPass = gate1Pass && gate2Pass && gate3Pass;
  const failures = [gate1Fail, gate2Fail, gate3Fail].filter(Boolean);

  els.safeRentBanner.className = `safe-rent-banner ${allPass ? "is-ready" : "is-blocked"}`;
  if (allPass) {
    const lat = stratumProbeState.latency_ms ? ` (${stratumProbeState.latency_ms}ms)` : "";
    els.safeRentTitle.textContent = t("safe_verified", { lat });
  } else if (gate3Checking) {
    els.safeRentTitle.textContent = t("safe_checking");
  } else {
    els.safeRentTitle.textContent = t("safe_blocked");
  }

  if (els.gateSync) {
    els.gateSync.className = `gate-item ${gate1Pass ? "is-pass" : "is-fail"}`;
    els.gateSync.textContent = `${gate1Pass ? "✓" : "✕"} 1. ${isSoloTab ? t("gate_sync_solo") : t("gate_sync_pool")}`;
  }
  if (els.gateTemplates) {
    els.gateTemplates.className = `gate-item ${gate2Pass ? "is-pass" : "is-fail"}`;
    els.gateTemplates.textContent = `${gate2Pass ? "✓" : "✕"} 2. ${isSoloTab ? t("gate_tpl_solo") : t("gate_tpl_pool")}`;
  }
  if (els.gateStratum) {
    els.gateStratum.className = `gate-item ${gate3Pass ? "is-pass" : "is-fail"}`;
    els.gateStratum.textContent = `${gate3Pass ? "✓" : gate3Checking ? "…" : "✕"} 3. ${t("gate_stratum")}`;
  }
  if (els.safeRentDetail) {
    if (failures.length > 0) {
      els.safeRentDetail.textContent = failures.join(" ");
      els.safeRentDetail.classList.remove("hidden");
    } else {
      els.safeRentDetail.textContent = "";
      els.safeRentDetail.classList.add("hidden");
    }
  }
  if (els.probeStratumBtn) {
    els.probeStratumBtn.disabled = hostIsLocalOnly || gate3Checking;
    els.probeStratumBtn.textContent = gate3Checking ? t("btn_testing") : t("btn_test_conn");
  }

  // Block 1-click MRR copy when host is local OR external probe hasn't passed
  const shouldGuardCopy = hostIsLocalOnly || !gate3Pass;
  if (els.copyL3Host) {
    els.copyL3Host.classList.toggle("is-muted", shouldGuardCopy);
    els.copyL3Host.title = hostIsLocalOnly
      ? t("host_local_copy_warn")
      : !gate3Pass
        ? t("badge_unverified")
        : "";
  }
  if (els.l3CopyNotice && !hostIsLocalOnly && gate3Pass) {
    els.l3CopyNotice.classList.add("hidden");
  }
  if (els.l3HostBadge) {
    if (hostIsLocalOnly) {
      els.l3HostBadge.className = "pill-mini pill-amber";
      els.l3HostBadge.textContent = t("host_badge_local");
    } else if (tunnelMismatch) {
      els.l3HostBadge.className = "pill-mini pill-amber";
      els.l3HostBadge.textContent = "Tunnel mismatch";
    } else if (allPass) {
      els.l3HostBadge.className = "pill-mini pill-green";
      els.l3HostBadge.textContent = t("host_badge_mrr");
    } else {
      els.l3HostBadge.className = "pill-mini pill-amber";
      els.l3HostBadge.textContent = gate3Checking ? t("badge_verifying") : t("badge_unverified");
    }
  }

  safeToRentState = {
    allPass,
    gate1: gate1Pass,
    gate2: gate2Pass,
    gate3: gate3Pass,
    summary: allPass ? "PASS (all 3 gates verified)" : failures.join(" | "),
  };
  updateHeroSummary();
  updateMyNodeAiHandoff();
}

function getMyNodeAiPromptText() {
  const node = latestStatus?.node || {};
  const gw = latestStatus?.gateway || {};
  const isSoloTab = selectedNodeMode === "solo";
  const nodeDesc = !latestStatus
    ? "not paired"
    : !node.running
      ? "stopped"
      : node.synced
        ? `synced at #${Number(node.tip_height || 0).toLocaleString()}`
        : `syncing (${Number(node.progress_pct || 0).toFixed(1)}%, #${Number(node.tip_height || 0).toLocaleString()})`;
  const gwDesc = !latestStatus
    ? "not paired"
    : !gw.running
      ? "stopped"
      : `${gw.pool_mode || "solo"} mode, serving_templates=${Boolean(gw.serving_templates ?? node.synced)}`;
  const activePort = fullPortValue;
  const endpointDesc = hostIsLocalOnly
    ? "Local only (not public for MRR)"
    : `${fullHostValue}:${activePort}`;

  return buildAiDiagnosticPrompt({
    page: "My Node (/my-node)",
    code: activeCode || "unpaired",
    mode: isSoloTab
      ? "Solo / Self-Hosted (0% fee)"
      : `Arc Pool (${formatPoolFees(latestPoolStats?.pool || {})})`,
    nodeState: nodeDesc,
    gatewayState: gwDesc,
    tunnelHost: endpointDesc,
    payoutAddress: latestStatus?.miner_address || "",
    safeToRentSummary: safeToRentState.summary,
  });
}

function updateMyNodeAiHandoff() {
  if (!els.aiChatgptLink && !els.aiClaudeLink) return;
  const urls = buildAssistantUrls(getMyNodeAiPromptText());
  if (els.aiChatgptLink) els.aiChatgptLink.href = urls.chatgpt;
  if (els.aiClaudeLink) els.aiClaudeLink.href = urls.claude;
}

async function pollPairedNode() {
  if (!activeCode) return;
  try {
    const res = await fetch(`/api/node-status?code=${encodeURIComponent(activeCode)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 404) {
        showPairingForm(t("my_code_not_found", { code: activeCode }));
      } else if (res.status === 429) {
        els.staleNoteText.textContent = t("my_rate_limited");
        els.staleNote.classList.remove("hidden");
      } else {
        showPairingForm(data.error || t("my_load_error"));
      }
      return;
    }

    renderNodeStatus(data);
    renderLight4(data, latestPoolStats);

    if (data.miner_address) {
      try {
        const statsRes = await fetch(`/api/stats?miner=${encodeURIComponent(data.miner_address)}`, {
          headers: { Accept: "application/json" },
        });
        if (statsRes.ok) {
          renderPoolStats(await statsRes.json());
        }
      } catch {
        // Keep solo / waiting state if stats endpoint is transiently unreachable
      }
    }
  } catch {
    els.staleNoteText.textContent = t("my_conn_interrupted");
    els.staleNote.classList.remove("hidden");
  }
}

function activateCode(rawCode, pushHistory = true) {
  const cleaned = String(rawCode || "").trim().toUpperCase();
  els.pairCodeInput.value = cleaned;
  if (!cleaned) {
    activeCode = "";
    if (pollTimer) clearInterval(pollTimer);
    showPairingForm("");
    return;
  }
  if (!PAIR_CODE_REGEX.test(cleaned)) {
    showPairingForm(t("my_code_invalid"));
    return;
  }

  activeCode = cleaned;
  if (pushHistory) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("code", activeCode);
    window.history.replaceState({}, "", nextUrl.toString());
  }

  if (pollTimer) clearInterval(pollTimer);
  pollPairedNode();
  pollTimer = setInterval(pollPairedNode, POLL_INTERVAL_MS);
}

function renderHashIndex(idx) {
  if (!els.l3RentalTip) return;
  const p50 = Number(idx?.rent_p50_median);
  if (Number.isFinite(p50) && p50 > 0) {
    els.l3RentalTip.innerHTML = t("rental_tip_live", { p50: Math.round(p50).toLocaleString() });
  } else {
    els.l3RentalTip.innerHTML = t("rental_tip_fallback");
  }
}

async function fetchHashIndex() {
  try {
    const res = await fetch("/api/hash-index", { headers: { Accept: "application/json" } });
    if (!res.ok) return;
    latestHashIndex = await res.json();
    renderHashIndex(latestHashIndex);
  } catch {
    renderHashIndex(null);
  }
}

function isLocalOrPrivateHost(rawHost) {
  const lowHost = String(rawHost || "").trim().toLowerCase();
  return (
    !lowHost ||
    lowHost === "localhost" ||
    lowHost === "localhost." ||
    lowHost === "0.0.0.0" ||
    lowHost === "::" ||
    lowHost === "[::]" ||
    lowHost === "::1" ||
    lowHost === "[::1]" ||
    lowHost === "this device (local)" ||
    /^0\.[0-9]+\.[0-9]+\.[0-9]+$/.test(lowHost) ||
    lowHost.startsWith("127.") ||
    lowHost.startsWith("10.") ||
    lowHost.startsWith("192.168.") ||
    lowHost.startsWith("169.254.") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(lowHost) ||
    /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./.test(lowHost) ||
    lowHost.startsWith("fe80:") ||
    lowHost.startsWith("[fe80:") ||
    lowHost.startsWith("::ffff:") ||
    lowHost.startsWith("[::ffff:") ||
    lowHost.endsWith(".local")
  );
}

function buildSwitchPoolCommand() {
  const hostRaw = els.nodeCustomHost ? els.nodeCustomHost.value.trim() : "";
  const portRaw = els.nodeCustomPort ? els.nodeCustomPort.value.trim() : "28915";
  const pubkeyRaw = els.nodeCustomPubkey ? els.nodeCustomPubkey.value.trim() : "";
  const urlRaw = els.nodeCustomUrl ? els.nodeCustomUrl.value.trim() : "";

  const safeHost = hostRaw.replace(/[^A-Za-z0-9.-]/g, "");
  const safePort =
    /^\d{1,5}$/.test(portRaw) && Number(portRaw) >= 1 && Number(portRaw) <= 65535
      ? portRaw
      : "28915";
  const validPubkey = /^[0-9a-fA-F]{128}$/.test(pubkeyRaw);
  const safePubkey = validPubkey ? pubkeyRaw.toLowerCase() : "<128-hex-pubkey>";
  const safeUrl = /^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:\/[A-Za-z0-9._~:/?#[\]@!()*+,;=%-]*)?$/.test(urlRaw)
    ? urlRaw
    : "";

  if (els.nodeCustomValidation) {
    if (!hostRaw && !pubkeyRaw) {
      els.nodeCustomValidation.textContent = t("custom_hint_default");
      els.nodeCustomValidation.className = "inline-note";
    } else if (!safeHost) {
      els.nodeCustomValidation.textContent = t("custom_err_host");
      els.nodeCustomValidation.className = "inline-note note-err";
    } else if (pubkeyRaw && !validPubkey) {
      els.nodeCustomValidation.textContent = t("custom_err_pubkey", { len: pubkeyRaw.length });
      els.nodeCustomValidation.className = "inline-note note-err";
    } else if (validPubkey) {
      els.nodeCustomValidation.textContent = t("custom_ok_ready", {
        endpoint: `${safeHost}:${safePort}`,
      });
      els.nodeCustomValidation.className = "inline-note note-ok";
    } else {
      els.nodeCustomValidation.textContent = t("custom_hint_pubkey");
      els.nodeCustomValidation.className = "inline-note";
    }
  }

  const urlArg = safeUrl ? ` --pool-url ${safeUrl}` : "";
  return `~/.arcxbt/bin/arc-node switch-pool custom --pool-host ${safeHost || "<pool-host>"} --pool-port ${safePort} --pool-pubkey ${safePubkey}${urlArg}`;
}

function applyNodeModeUi() {
  const isPoolTab = selectedNodeMode === "pool";
  const isSoloTab = selectedNodeMode === "solo";
  const isCustomTab = selectedNodeMode === "custom";
  if (els.nodeModePool) {
    els.nodeModePool.classList.toggle("is-active", isPoolTab);
    els.nodeModePool.setAttribute("aria-selected", String(isPoolTab));
  }
  if (els.nodeModeSolo) {
    els.nodeModeSolo.classList.toggle("is-active", isSoloTab);
    els.nodeModeSolo.setAttribute("aria-selected", String(isSoloTab));
  }
  if (els.nodeModeCustom) {
    els.nodeModeCustom.classList.toggle("is-active", isCustomTab);
    els.nodeModeCustom.setAttribute("aria-selected", String(isCustomTab));
  }
  if (els.nodeModeSummary) {
    els.nodeModeSummary.innerHTML = isSoloTab
      ? t("mode_desc_solo")
      : isCustomTab
        ? t("mode_desc_custom_node")
        : t("mode_desc_pool");
  }
  if (els.nodeCustomPoolPanel) {
    els.nodeCustomPoolPanel.classList.toggle("hidden", !isCustomTab);
  }

  if (!latestStatus) return;
  const gw = latestStatus.gateway || {};
  const stratum = latestStatus.stratum || {};
  const actualMode = gw.pool_mode === "solo" ? "solo" : isExternalPool(gw) ? "custom" : "pool";

  // Show subtle 1-click switch command when viewing Solo or Arc Pool tab while node is on another mode
  if (els.nodeModeSwitchStrip && els.nodeModeSwitchLabel && els.nodeModeSwitchCmd) {
    if ((isSoloTab || isPoolTab) && selectedNodeMode !== actualMode) {
      const currentLabel =
        actualMode === "solo"
          ? t("mode_label_solo")
          : actualMode === "custom"
            ? getExternalPoolMeta(gw).name
            : t("mode_label_arc");
      const targetLabel = isSoloTab ? t("mode_label_solo") : t("mode_label_arc");
      const switchCmd = isSoloTab
        ? "~/.arcxbt/bin/arc-node switch-pool solo"
        : "~/.arcxbt/bin/arc-node switch-pool arc";
      els.nodeModeSwitchLabel.textContent = t("switch_strip_label", {
        current: currentLabel,
        target: targetLabel,
      });
      els.nodeModeSwitchCmd.textContent = switchCmd;
      els.nodeModeSwitchStrip.classList.remove("hidden");
    } else {
      els.nodeModeSwitchStrip.classList.add("hidden");
    }
  }

  // Pre-fill Other Pool fields from live external pool if untouched
  if (isCustomTab && isExternalPool(gw)) {
    const meta = getExternalPoolMeta(gw);
    if (els.nodeCustomHost && !els.nodeCustomHost.value.trim() && meta.host) {
      els.nodeCustomHost.value = meta.host;
    }
    if (els.nodeCustomPort && gw.pool_port && els.nodeCustomPort.value === "28915") {
      els.nodeCustomPort.value = String(gw.pool_port);
    }
    if (els.nodeCustomUrl && !els.nodeCustomUrl.value.trim() && meta.url) {
      els.nodeCustomUrl.value = meta.url;
    }
  }
  if (isCustomTab) {
    buildSwitchPoolCommand();
  }

  fullWorkerValue = latestStatus.worker_name
    ? `${latestStatus.miner_address}.${latestStatus.worker_name}`
    : latestStatus.miner_address;

  let rawHost = "";
  let portDisplay = "23334";
  let pwDisplay = stratum.password_hint || "x";

  if (isPoolTab) {
    // Arc Pool tab: always show Arc Mining Pool's canonical hosted endpoint & port
    rawHost = "datum.arcxbt.com";
    portDisplay = "23335";
    if (!stratum.password_hint || stratum.password_hint === "x") {
      pwDisplay = "x";
    }
  } else {
    // Solo / Self-Hosted or Other Pool tab: point MRR at your own node's public tunnel or local gateway
    rawHost = String(stratum.public_host || "").trim();
    portDisplay = stratum.public_port ? String(stratum.public_port) : "23334";
  }

  const isLocalHost = isLocalOrPrivateHost(rawHost);
  hostIsLocalOnly = isLocalHost;
  fullHostValue = isLocalHost ? "127.0.0.1" : rawHost;
  fullPortValue = portDisplay;

  els.l3Host.textContent = isLocalHost ? `${t("host_local")}:${portDisplay}` : `${rawHost}:${portDisplay}`;
  if (els.l3Port) els.l3Port.textContent = portDisplay;
  els.l3Worker.textContent = fullWorkerValue;
  els.l3Worker.title = fullWorkerValue;
  els.l3Password.textContent = pwDisplay;

  if (els.l3LocalGuardrail) {
    els.l3LocalGuardrail.classList.toggle("hidden", !isLocalHost);
  }
  if (els.l3LocalTooltip) {
    els.l3LocalTooltip.title = t("host_local_tooltip");
  }

  evaluateSafeToRent();
  if (!isLocalHost) {
    runStratumProbe(fullHostValue, portDisplay, false);
  }
}

initLanguageMenu(() => {
  const currentTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  applyTheme(currentTheme);
  applyNodeModeUi();
  if (latestStatus) renderNodeStatus(latestStatus);
  if (latestStatus || latestPoolStats) renderLight4(latestStatus, latestPoolStats);
  renderLaunchBanner(latestPoolStats?.pool || {});
  renderHashIndex(latestHashIndex);
});

if (els.nodeModePool) {
  els.nodeModePool.addEventListener("click", () => {
    userPickedNodeMode = true;
    selectedNodeMode = "pool";
    applyNodeModeUi();
  });
}
if (els.nodeModeSolo) {
  els.nodeModeSolo.addEventListener("click", () => {
    userPickedNodeMode = true;
    selectedNodeMode = "solo";
    applyNodeModeUi();
  });
}
if (els.nodeModeCustom) {
  els.nodeModeCustom.addEventListener("click", () => {
    userPickedNodeMode = true;
    selectedNodeMode = "custom";
    applyNodeModeUi();
  });
}
[els.nodeCustomHost, els.nodeCustomPort, els.nodeCustomPubkey, els.nodeCustomUrl].forEach((input) => {
  if (input) input.addEventListener("input", buildSwitchPoolCommand);
});
if (els.copySwitchPoolBtn) {
  els.copySwitchPoolBtn.addEventListener("click", async () => {
    const cmd = buildSwitchPoolCommand();
    try {
      await navigator.clipboard.writeText(cmd);
      els.copySwitchPoolBtn.textContent = t("btn_copied");
      showToast("Switch-pool command copied");
      setTimeout(() => {
        els.copySwitchPoolBtn.textContent = "Copy Switch Command";
      }, 1800);
    } catch {
      showToast("Could not access clipboard");
    }
  });
}
if (els.copyModeSwitchBtn && els.nodeModeSwitchCmd) {
  els.copyModeSwitchBtn.addEventListener("click", () => {
    const cmd = els.nodeModeSwitchCmd.textContent.trim();
    if (!cmd) return;
    copyWithFeedback(els.copyModeSwitchBtn, cmd);
    showToast("Switch command copied");
  });
}
if (els.windowBtn24h) {
  els.windowBtn24h.addEventListener("click", () => {
    selectedActivityWindow = "24h";
    renderLight4(latestStatus, latestPoolStats);
  });
}
if (els.windowBtn14d) {
  els.windowBtn14d.addEventListener("click", () => {
    selectedActivityWindow = "14d";
    renderLight4(latestStatus, latestPoolStats);
  });
}
if (els.probeStratumBtn) {
  els.probeStratumBtn.addEventListener("click", () => {
    runStratumProbe(fullHostValue, fullPortValue, true);
  });
}
if (els.aiCopyPromptBtn) {
  els.aiCopyPromptBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getMyNodeAiPromptText());
      showToast("Redacted AI prompt & status copied");
    } catch {
      showToast("Could not access clipboard");
    }
  });
}

try {
  applyTheme(localStorage.getItem("arcxbt-theme") === "dark" ? "dark" : "light");
} catch {
  applyTheme("light");
}

els.themeToggleBtn.addEventListener("click", () => {
  applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
});

els.refreshBtn.addEventListener("click", () => {
  pollPairedNode();
  fetchHashIndex();
  if (!hostIsLocalOnly) {
    runStratumProbe(fullHostValue, fullPortValue, true);
  }
});

els.switchCodeBtn.addEventListener("click", () => {
  if (pollTimer) clearInterval(pollTimer);
  els.pairCodeInput.value = activeCode;
  showPairingForm("");
  els.pairCodeInput.focus();
  els.pairCodeInput.select();
});

els.pairForm.addEventListener("submit", (e) => {
  e.preventDefault();
  activateCode(els.pairCodeInput.value, true);
});

els.copyRestartKnots.addEventListener("click", () =>
  copyWithFeedback(els.copyRestartKnots, "arc-node restart knots")
);
els.copyRestartGw.addEventListener("click", () =>
  copyWithFeedback(els.copyRestartGw, "arc-node restart gateway")
);
els.copyL3Host.addEventListener("click", () => {
  const hostPortValue = `${fullHostValue}:${fullPortValue}`;
  const needsGuard = hostIsLocalOnly || !safeToRentState.gate3;
  if (needsGuard && els.l3CopyNotice) {
    const reason = hostIsLocalOnly
      ? t("host_local_copy_warn")
      : "External Stratum handshake is not verified yet — renting hash on MRR now could waste BTC.";
    els.l3CopyNotice.innerHTML = `${escapeHtml(reason)} <button type="button" class="override-copy-link" id="override-copy-host-btn">Copy anyway</button>`;
    els.l3CopyNotice.classList.remove("hidden");
    const overrideBtn = document.getElementById("override-copy-host-btn");
    if (overrideBtn) {
      overrideBtn.addEventListener("click", () => {
        copyWithFeedback(els.copyL3Host, hostPortValue);
        els.l3CopyNotice.classList.add("hidden");
        showToast("Copied unverified host:port");
      });
    }
    if (copyNoticeTimer) clearTimeout(copyNoticeTimer);
    copyNoticeTimer = setTimeout(() => {
      els.l3CopyNotice.classList.add("hidden");
    }, 6500);
    return;
  }
  copyWithFeedback(els.copyL3Host, hostPortValue);
});
if (els.copyL3Port) {
  els.copyL3Port.addEventListener("click", () => copyWithFeedback(els.copyL3Port, fullPortValue));
}
els.copyL3Worker.addEventListener("click", () => copyWithFeedback(els.copyL3Worker, fullWorkerValue));
els.copyL3Password.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Password, els.l3Password.textContent.trim())
);

els.showOrderQrBtn.addEventListener("click", () => {
  const host = fullHostValue || "127.0.0.1";
  const port = fullPortValue || "23334";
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
fetchHashIndex();
fetch("/api/stats", { headers: { Accept: "application/json" } })
  .then((res) => (res.ok ? res.json() : null))
  .then((stats) => {
    if (stats) renderPoolStats(stats);
  })
  .catch(() => {
    renderLaunchBanner();
  });

// Auto-refresh immediately when returning to a backgrounded/throttled tab
let lastAutoWakeAt = 0;
function wakeAndPoll() {
  if (!activeCode) return;
  const now = Date.now();
  if (now - lastAutoWakeAt < 2500) return;
  lastAutoWakeAt = now;
  pollPairedNode();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") wakeAndPoll();
});
window.addEventListener("focus", wakeAndPoll);
