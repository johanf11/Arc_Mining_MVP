import { renderQrSvg } from "./qr.js";
import { initLanguageMenu, t } from "./i18n.js";

const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const POLL_INTERVAL_MS = 12000;

let activeCode = "";
let latestStatus = null;
let latestPoolStats = null;
let latestHashIndex = null;
let fullWorkerValue = "";
let fullHostValue = "";
let hostIsLocalOnly = true;
let selectedNodeMode = "pool";
let userPickedNodeMode = false;
let copyNoticeTimer = null;
let pollTimer = null;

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
  // Step 3
  light3: document.getElementById("light-3"),
  light3Badge: document.getElementById("light-3-badge"),
  light3Status: document.getElementById("light-3-status"),
  nodeModePool: document.getElementById("node-mode-pool"),
  nodeModeSolo: document.getElementById("node-mode-solo"),
  nodeModeSummary: document.getElementById("node-mode-summary"),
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
  // Step 4
  light4: document.getElementById("light-4"),
  light4Badge: document.getElementById("light-4-badge"),
  light4Status: document.getElementById("light-4-status"),
  l4Hashrate: document.getElementById("l4-hashrate"),
  l4Shares: document.getElementById("l4-shares"),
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

function renderNodeStatus(data) {
  latestStatus = data;
  els.pairEmptyState.classList.add("hidden");
  els.pairError.classList.add("hidden");
  els.pairedHeader.classList.remove("hidden");
  els.pairedContent.classList.remove("hidden");

  els.switchCodeBtn.textContent = data.pair_code;
  els.metaWorker.textContent = data.worker_name || t("my_default_device");
  els.metaAddress.textContent = shortAddr(data.miner_address);
  els.metaAddress.title = data.miner_address;
  els.metaUpdated.textContent = formatAgeSeconds(data.age_seconds);
  els.metaPoolLink.href = `/?miner=${encodeURIComponent(data.miner_address)}`;

  if (data.stale) {
    els.staleNoteText.textContent = t("my_stale_note", { age: formatAgeSeconds(data.age_seconds) });
    els.staleNote.classList.remove("hidden");
  } else {
    els.staleNote.classList.add("hidden");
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
  const gw = data.gateway || {};
  const isSolo = gw.pool_mode === "solo";
  els.l2Version.textContent = `ratum-gateway ${gw.ratum_version || "0.1.74"}`;
  els.l2Fee.textContent = isSolo ? t("mode_solo_fee") : t("mode_pool_fee");

  if (!gw.running) {
    setRowState(els.light2, els.light2Badge, "red", t("step2_offline_badge"));
    els.light2Status.textContent = t("step2_offline_desc");
    els.l2StoppedBox.classList.remove("hidden");
  } else if (gw.pool_connected) {
    setRowState(els.light2, els.light2Badge, "green", t("step2_connected_badge"));
    els.light2Status.textContent = isSolo ? t("step2_connected_solo") : t("step2_connected_pool");
    els.l2StoppedBox.classList.add("hidden");
  } else {
    setRowState(els.light2, els.light2Badge, "amber", t("step2_connecting_badge"));
    els.light2Status.textContent = t("step2_connecting_desc");
    els.l2StoppedBox.classList.add("hidden");
  }

  // Step 3: Ready for Hash
  if (!userPickedNodeMode) {
    selectedNodeMode = isSolo ? "solo" : "pool";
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

  // Overall Hero Summary
  if (!node.running || !gw.running) {
    setOverallPill("red", t("hero_pill_attention"));
    els.nodeHeadline.textContent = t("hero_title_attention");
    els.nodeSubline.textContent = t("hero_sub_attention");
  } else if (!node.synced) {
    setOverallPill("amber", t("hero_pill_syncing", { pct: pct.toFixed(1) }));
    els.nodeHeadline.textContent = t("hero_title_connected");
    els.nodeSubline.textContent = t("hero_sub_syncing");
  } else if (els.light4.dataset.state === "green") {
    setOverallPill("green", t("hero_pill_active"));
    els.nodeHeadline.textContent = t("hero_title_mining");
    els.nodeSubline.textContent = t("hero_sub_mining");
  } else {
    setOverallPill("green", t("hero_pill_ready"));
    els.nodeHeadline.textContent = t("hero_title_ready");
    els.nodeSubline.textContent = t("hero_sub_ready");
  }

  updateChecklistCount();
}

function renderPoolStats(stats) {
  latestPoolStats = stats;
  const workers = Array.isArray(stats?.workers) ? stats.workers : [];
  const blocks = Array.isArray(stats?.blocks) ? stats.blocks : [];

  const totalThs = workers.reduce((sum, w) => sum + Number(w.hashrate_ths || 0), 0);
  const validShares = workers.reduce((sum, w) => sum + Number(w.valid_shares_10m || 0), 0);

  els.l4Hashrate.textContent = `${totalThs.toFixed(2)} TH/s`;
  els.l4Shares.textContent = validShares.toLocaleString();

  if (validShares > 0 || totalThs > 0) {
    setRowState(els.light4, els.light4Badge, "green", t("step4_active_badge"));
    els.light4Status.textContent = t("step4_active_desc", {
      ths: totalThs.toFixed(2),
      shares: validShares,
    });
    if (latestStatus?.node?.running && latestStatus?.gateway?.running && latestStatus?.node?.synced) {
      setOverallPill("green", t("hero_pill_active"));
      els.nodeHeadline.textContent = t("hero_title_mining");
      els.nodeSubline.textContent = t("hero_sub_mining");
    }
  } else {
    setRowState(els.light4, els.light4Badge, "amber", t("step4_waiting_badge"));
    els.light4Status.textContent = t("step4_waiting_desc");
  }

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

  updateChecklistCount();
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

    if (data.miner_address) {
      try {
        const statsRes = await fetch(`/api/stats?miner=${encodeURIComponent(data.miner_address)}`, {
          headers: { Accept: "application/json" },
        });
        if (statsRes.ok) {
          renderPoolStats(await statsRes.json());
        }
      } catch {
        // Keep waiting state if stats endpoint is transiently unreachable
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

function applyNodeModeUi() {
  const isSoloTab = selectedNodeMode === "solo";
  if (els.nodeModePool) {
    els.nodeModePool.classList.toggle("is-active", !isSoloTab);
    els.nodeModePool.setAttribute("aria-selected", String(!isSoloTab));
  }
  if (els.nodeModeSolo) {
    els.nodeModeSolo.classList.toggle("is-active", isSoloTab);
    els.nodeModeSolo.setAttribute("aria-selected", String(isSoloTab));
  }
  if (els.nodeModeSummary) {
    els.nodeModeSummary.innerHTML = isSoloTab ? t("mode_desc_solo") : t("mode_desc_pool");
  }

  if (!latestStatus) return;
  const gw = latestStatus.gateway || {};
  const stratum = latestStatus.stratum || {};

  fullWorkerValue = latestStatus.worker_name
    ? `${latestStatus.miner_address}.${latestStatus.worker_name}`
    : latestStatus.miner_address;

  let rawHost = "";
  let portDisplay = "23334";
  let pwDisplay = stratum.password_hint || "x";

  if (!isSoloTab) {
    // Arc Pool tab: show Arc Mining Pool hosted endpoint & port
    rawHost = String(gw.pool_host || "").trim() || "datum.arcxbt.com";
    portDisplay = String(gw.pool_port || 23335);
    if (!stratum.password_hint || stratum.password_hint === "x") {
      pwDisplay = "x";
    }
  } else {
    // Solo / Self-Hosted tab: show node's own public tunnel or local gateway
    rawHost = String(stratum.public_host || "").trim();
    portDisplay = stratum.public_port ? String(stratum.public_port) : "23334";
  }

  const isLocalHost = isLocalOrPrivateHost(rawHost);
  hostIsLocalOnly = isLocalHost;
  fullHostValue = isLocalHost ? "127.0.0.1" : rawHost;

  els.l3Host.textContent = isLocalHost ? t("host_local") : rawHost;
  els.l3Port.textContent = portDisplay;
  els.l3Worker.textContent = fullWorkerValue;
  els.l3Worker.title = fullWorkerValue;
  els.l3Password.textContent = pwDisplay;

  if (els.l3HostBadge) {
    els.l3HostBadge.className = `pill-mini ${isLocalHost ? "pill-amber" : "pill-green"}`;
    els.l3HostBadge.textContent = isLocalHost ? t("host_badge_local") : t("host_badge_mrr");
  }
  if (els.l3LocalGuardrail) {
    els.l3LocalGuardrail.classList.toggle("hidden", !isLocalHost);
  }
  if (els.l3LocalTooltip) {
    els.l3LocalTooltip.title = t("host_local_tooltip");
  }
  if (els.copyL3Host) {
    els.copyL3Host.classList.toggle("is-muted", isLocalHost);
    els.copyL3Host.title = isLocalHost ? t("host_local_copy_warn") : "";
  }
  if (els.l3CopyNotice && !isLocalHost) {
    els.l3CopyNotice.classList.add("hidden");
  }
}

initLanguageMenu(() => {
  const currentTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  applyTheme(currentTheme);
  applyNodeModeUi();
  if (latestStatus) renderNodeStatus(latestStatus);
  if (latestPoolStats) renderPoolStats(latestPoolStats);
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
  if (hostIsLocalOnly && els.l3CopyNotice) {
    els.l3CopyNotice.textContent = t("host_local_copy_warn");
    els.l3CopyNotice.classList.remove("hidden");
    if (copyNoticeTimer) clearTimeout(copyNoticeTimer);
    copyNoticeTimer = setTimeout(() => {
      els.l3CopyNotice.classList.add("hidden");
    }, 4500);
    return;
  }
  copyWithFeedback(els.copyL3Host, fullHostValue);
});
els.copyL3Port.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Port, els.l3Port.textContent.trim())
);
els.copyL3Worker.addEventListener("click", () => copyWithFeedback(els.copyL3Worker, fullWorkerValue));
els.copyL3Password.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Password, els.l3Password.textContent.trim())
);

els.showOrderQrBtn.addEventListener("click", () => {
  const host = fullHostValue || "127.0.0.1";
  const port = els.l3Port.textContent.trim() || "23334";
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
