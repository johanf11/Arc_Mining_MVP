import { renderQrSvg } from "./qr.js";

const PAIR_CODE_REGEX = /^ARC-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const POLL_INTERVAL_MS = 12000;

let activeCode = "";
let latestStatus = null;
let fullWorkerValue = "";
let fullHostValue = "";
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
  l3Host: document.getElementById("l3-host"),
  l3Port: document.getElementById("l3-port"),
  l3Worker: document.getElementById("l3-worker"),
  l3Password: document.getElementById("l3-password"),
  copyL3Host: document.getElementById("copy-l3-host"),
  copyL3Port: document.getElementById("copy-l3-port"),
  copyL3Worker: document.getElementById("copy-l3-worker"),
  copyL3Password: document.getElementById("copy-l3-password"),
  showOrderQrBtn: document.getElementById("show-order-qr-btn"),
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
  if (s < 15) return "Just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

async function copyWithFeedback(button, text) {
  if (!text || text === "--") return;
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
    button.classList.add("is-copied");
    setTimeout(() => {
      button.textContent = original;
      button.classList.remove("is-copied");
    }, 1800);
  } catch {
    button.textContent = "Failed";
    setTimeout(() => {
      button.textContent = original;
    }, 1800);
  }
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
  els.checklistCount.textContent = `${ready} of 4 ready`;
}

function renderNodeStatus(data) {
  latestStatus = data;
  els.pairEmptyState.classList.add("hidden");
  els.pairError.classList.add("hidden");
  els.pairedHeader.classList.remove("hidden");
  els.pairedContent.classList.remove("hidden");

  els.switchCodeBtn.textContent = data.pair_code;
  els.metaWorker.textContent = data.worker_name || "My Laptop";
  els.metaAddress.textContent = shortAddr(data.miner_address);
  els.metaAddress.title = data.miner_address;
  els.metaUpdated.textContent = formatAgeSeconds(data.age_seconds);
  els.metaPoolLink.href = `/?miner=${encodeURIComponent(data.miner_address)}`;

  if (data.stale) {
    els.staleNoteText.textContent = `Last update ${formatAgeSeconds(data.age_seconds)}. Run "arc-node link" on your device to refresh.`;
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
    setRowState(els.light1, els.light1Badge, "red", "Paused");
    els.light1Status.textContent = "Your Bitcoin node is paused.";
    els.l1ProgressWrap.classList.add("hidden");
    els.l1StoppedBox.classList.remove("hidden");
  } else if (node.synced) {
    setRowState(els.light1, els.light1Badge, "green", "Synced");
    els.light1Status.textContent = `Up to date at block #${Number(node.tip_height || 0).toLocaleString()}.`;
    els.l1ProgressWrap.classList.add("hidden");
    els.l1StoppedBox.classList.add("hidden");
  } else {
    setRowState(els.light1, els.light1Badge, "amber", `${pct.toFixed(1)}%`);
    els.light1Status.textContent = "Syncing quietly in the background.";
    els.l1ProgressWrap.classList.remove("hidden");
    els.l1StoppedBox.classList.add("hidden");
  }

  // Step 2: Mining Gateway
  const gw = data.gateway || {};
  const isSolo = gw.pool_mode === "solo";
  els.l2Version.textContent = `ratum-gateway ${gw.ratum_version || "0.1.74"}`;
  els.l2Fee.textContent = isSolo ? "Solo · 0% fee" : "Arc Pool · 0.5% fee";

  if (!gw.running) {
    setRowState(els.light2, els.light2Badge, "red", "Offline");
    els.light2Status.textContent = "Your mining gateway is not running.";
    els.l2StoppedBox.classList.remove("hidden");
  } else if (gw.pool_connected) {
    setRowState(els.light2, els.light2Badge, "green", "Connected");
    els.light2Status.textContent = isSolo
      ? "Connected directly to your node (Solo mode, 0% fee)."
      : "Connected to Arc Mining Pool (0.5% flat fee).";
    els.l2StoppedBox.classList.add("hidden");
  } else {
    setRowState(els.light2, els.light2Badge, "amber", "Connecting");
    els.light2Status.textContent = "Connecting to Arc Mining Pool...";
    els.l2StoppedBox.classList.add("hidden");
  }

  // Step 3: Ready for Hash
  const stratum = data.stratum || {};
  fullWorkerValue = data.worker_name
    ? `${data.miner_address}.${data.worker_name}`
    : data.miner_address;
  fullHostValue = stratum.public_host || "127.0.0.1";
  const hostDisplay = stratum.public_host ? stratum.public_host : "This device (local)";
  const portDisplay = stratum.public_port ? String(stratum.public_port) : "23334";
  const pwDisplay = stratum.password_hint || "x";

  els.l3Host.textContent = hostDisplay;
  els.l3Port.textContent = portDisplay;
  els.l3Worker.textContent = fullWorkerValue;
  els.l3Worker.title = fullWorkerValue;
  els.l3Password.textContent = pwDisplay;

  if (stratum.ready && (stratum.public_host || stratum.reachability === "lan" || stratum.reachability === "local")) {
    setRowState(els.light3, els.light3Badge, "green", "Ready");
    els.light3Status.textContent = "Ready to accept hashrate. Copy your details below.";
  } else if (gw.running) {
    setRowState(els.light3, els.light3Badge, "amber", "Starting");
    els.light3Status.textContent = "Warming up your mining port...";
  } else {
    setRowState(els.light3, els.light3Badge, "red", "Not ready");
    els.light3Status.textContent = "Start your node and gateway first.";
  }

  // Overall Hero Summary
  if (!node.running || !gw.running) {
    setOverallPill("red", "Action needed");
    els.nodeHeadline.textContent = "Your node needs attention";
    els.nodeSubline.textContent = "One of your local services is paused. See the step below to restart it.";
  } else if (!node.synced) {
    setOverallPill("amber", `Syncing · ${pct.toFixed(1)}%`);
    els.nodeHeadline.textContent = "Your node is connected";
    els.nodeSubline.textContent = "Finishing initial sync quietly in the background. You're all set.";
  } else if (els.light4.dataset.state === "green") {
    setOverallPill("green", "Mining active");
    els.nodeHeadline.textContent = "You're mining Bitcoin";
    els.nodeSubline.textContent = "Your node is synced, connected, and submitting live shares.";
  } else {
    setOverallPill("green", "Ready to mine");
    els.nodeHeadline.textContent = "Your node is ready";
    els.nodeSubline.textContent = "Point your hashrate using the details below to start earning.";
  }

  updateChecklistCount();
}

function renderPoolStats(stats) {
  const workers = Array.isArray(stats?.workers) ? stats.workers : [];
  const blocks = Array.isArray(stats?.blocks) ? stats.blocks : [];

  const totalThs = workers.reduce((sum, w) => sum + Number(w.hashrate_ths || 0), 0);
  const validShares = workers.reduce((sum, w) => sum + Number(w.valid_shares_10m || 0), 0);

  els.l4Hashrate.textContent = `${totalThs.toFixed(2)} TH/s`;
  els.l4Shares.textContent = validShares.toLocaleString();

  if (validShares > 0 || totalThs > 0) {
    setRowState(els.light4, els.light4Badge, "green", "Active");
    els.light4Status.textContent = `${totalThs.toFixed(2)} TH/s · ${validShares} valid share(s) in the last 10 minutes.`;
    if (latestStatus?.node?.running && latestStatus?.gateway?.running && latestStatus?.node?.synced) {
      setOverallPill("green", "Mining active");
      els.nodeHeadline.textContent = "You're mining Bitcoin";
      els.nodeSubline.textContent = "Your node is synced, connected, and submitting live shares.";
    }
  } else {
    setRowState(els.light4, els.light4Badge, "amber", "Waiting");
    els.light4Status.textContent = "Waiting for your first share.";
  }

  if (blocks.length > 0) {
    els.l4BlocksWrap.classList.remove("hidden");
    els.l4BlocksTbody.innerHTML = blocks
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const badge = b.matured_status
          ? '<span class="pill-mini pill-green">Spendable</span>'
          : `<span class="pill-mini pill-amber">~${escapeHtml(b.estimated_days_until_mature)}d left</span>`;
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
        showPairingForm(`Code ${activeCode} wasn't found. Run "arc-node link" on your device to get a fresh link.`);
      } else if (res.status === 429) {
        els.staleNoteText.textContent = "Checking paused briefly — will resume automatically.";
        els.staleNote.classList.remove("hidden");
      } else {
        showPairingForm(data.error || "Unable to load node status right now.");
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
    els.staleNoteText.textContent = "Connection interrupted — retrying automatically.";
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
    showPairingForm("Please enter a valid code like ARC-7K2M.");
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

try {
  applyTheme(localStorage.getItem("arcxbt-theme") === "dark" ? "dark" : "light");
} catch {
  applyTheme("light");
}

els.themeToggleBtn.addEventListener("click", () => {
  applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
});

els.refreshBtn.addEventListener("click", () => pollPairedNode());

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
els.copyL3Host.addEventListener("click", () => copyWithFeedback(els.copyL3Host, fullHostValue));
els.copyL3Port.addEventListener("click", () =>
  copyWithFeedback(els.copyL3Port, els.l3Port.textContent.trim())
);
els.copyL3Worker.addEventListener("click", () => copyWithFeedback(els.copyL3Worker, fullWorkerValue));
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
