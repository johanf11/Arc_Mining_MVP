const XBT_ADDR_REGEX = /^xbt1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,59}$/;

let selectedMode = "local";
let currentDatumHost = "pool.arcxbt.example";
let currentDatumPort = "23335";

const els = {
  modeBadge: document.getElementById("mode-badge"),
  noticeBanner: document.getElementById("notice-banner"),
  metricHashrate: document.getElementById("metric-hashrate"),
  metricShares: document.getElementById("metric-shares"),
  metricWorkers: document.getElementById("metric-workers"),
  metricEndpoint: document.getElementById("metric-endpoint"),
  metricBlocks: document.getElementById("metric-blocks"),
  metricTip: document.getElementById("metric-tip"),
  feeDisplay: document.getElementById("fee-display"),
  charityDisplay: document.getElementById("charity-display"),
  blocksTbody: document.getElementById("blocks-tbody"),
  workersTbody: document.getElementById("workers-tbody"),
  inputAddress: document.getElementById("input-address"),
  inputWorker: document.getElementById("input-worker"),
  addrValidation: document.getElementById("addr-validation"),
  generatedCmd: document.getElementById("generated-cmd"),
  copyCmdBtn: document.getElementById("copy-cmd-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  minerFilterForm: document.getElementById("miner-filter-form"),
  minerFilterInput: document.getElementById("miner-filter-input"),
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

function updateOnboardingCommand() {
  const addr = els.inputAddress.value.trim();
  const worker = (els.inputWorker.value.trim() || "laptop-01").replace(/[^a-zA-Z0-9._-]/g, "");
  const displayAddr = addr || "xbt1qreplacewithyourpublicbech32payoutaddress00";

  if (!addr) {
    els.addrValidation.textContent = "";
    els.addrValidation.className = "validation-hint";
  } else if (XBT_ADDR_REGEX.test(addr)) {
    els.addrValidation.textContent = "Valid XBT Bech32 public payout address.";
    els.addrValidation.className = "validation-hint ok";
  } else {
    els.addrValidation.textContent = "Address must start with xbt1 followed by 38-59 lowercase Bech32 characters (never enter private keys).";
    els.addrValidation.className = "validation-hint err";
  }

  els.generatedCmd.textContent =
    `./client-onboarding/connect-to-pool.sh --mode ${selectedMode} --address ${displayAddr} --worker ${worker} --pool-host ${currentDatumHost} --pool-port ${currentDatumPort}`;
}

function renderStats(data) {
  const isLive = data.mode === "live";
  els.modeBadge.textContent = isLive ? "LIVE AWS POOL" : "PROTOTYPE MODE";
  els.modeBadge.className = `badge ${isLive ? "badge-ok" : "badge-warn"}`;

  if (data.notice) {
    els.noticeBanner.textContent = data.notice;
    els.noticeBanner.classList.remove("hidden");
  } else {
    els.noticeBanner.classList.add("hidden");
  }

  const pool = data.pool || {};
  const net = data.network || {};
  const ths = Number(pool.total_hashrate_ths || 0);
  els.metricHashrate.textContent = `${ths.toFixed(2)} TH/s`;
  els.metricShares.textContent = `${pool.valid_shares_10m || 0} valid / ${pool.invalid_shares_10m || 0} invalid (10m)`;
  els.metricWorkers.textContent = String(pool.active_workers ?? 0);
  els.metricEndpoint.textContent = `DATUM: ${pool.datum_endpoint || "--"}`;
  els.metricBlocks.textContent = String(pool.blocks_mined ?? 0);
  els.metricTip.textContent = `Tip Height: ${Number(net.current_tip_height || 0).toLocaleString()}`;
  els.feeDisplay.textContent = `${pool.pool_fee_percent ?? 1.5}%`;
  els.charityDisplay.textContent = `${pool.charity_split_percent ?? 0.5}%`;

  if (pool.datum_endpoint && pool.datum_endpoint.includes(":")) {
    const [host, port] = pool.datum_endpoint.split(":");
    currentDatumHost = host;
    currentDatumPort = port;
    updateOnboardingCommand();
  }

  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  if (blocks.length === 0) {
    els.blocksTbody.innerHTML = '<tr><td colspan="6" class="empty">No blocks recorded yet.</td></tr>';
  } else {
    els.blocksTbody.innerHTML = blocks
      .map((b) => {
        const pct = Math.min(100, Math.max(0, Number(b.maturity_progress_percent || 0)));
        const statusBadge = b.matured_status
          ? '<span class="badge badge-ok">Matured</span>'
          : `<span class="badge badge-warn">Locked (${b.estimated_days_until_mature}d left)</span>`;
        return `
          <tr>
            <td class="mono">${Number(b.height).toLocaleString()}</td>
            <td class="mono" title="${b.hash}">${shortHash(b.hash)}</td>
            <td class="mono">${Number(b.reward_xbt).toFixed(4)} XBT</td>
            <td class="mono">${Number(b.maturity_block_height).toLocaleString()}</td>
            <td>
              <span class="progress-track"><span class="progress-fill" style="width:${pct}%"></span></span>
              <span class="mono">${pct.toFixed(1)}%</span>
            </td>
            <td>${statusBadge}</td>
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
            <td>${formatAge(w.last_share_ts)}</td>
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
    els.modeBadge.textContent = "API UNREACHABLE";
    els.modeBadge.className = "badge badge-warn";
    els.noticeBanner.textContent = `Could not load /api/stats: ${err.message}`;
    els.noticeBanner.classList.remove("hidden");
  }
}

document.querySelectorAll(".toggle-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".toggle-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedMode = btn.dataset.mode || "local";
    updateOnboardingCommand();
  });
});

els.inputAddress.addEventListener("input", updateOnboardingCommand);
els.inputWorker.addEventListener("input", updateOnboardingCommand);
els.refreshBtn.addEventListener("click", fetchStats);

els.copyCmdBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.generatedCmd.textContent);
    els.copyCmdBtn.textContent = "Copied";
    setTimeout(() => {
      els.copyCmdBtn.textContent = "Copy";
    }, 1500);
  } catch {
    els.copyCmdBtn.textContent = "Select & Copy";
  }
});

els.minerFilterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  fetchStats();
});

// Pre-fill miner filter from URL (?miner=xbt1...)
const urlMiner = new URLSearchParams(window.location.search).get("miner");
if (urlMiner) {
  els.minerFilterInput.value = urlMiner;
  els.inputAddress.value = urlMiner;
}

updateOnboardingCommand();
fetchStats();
setInterval(fetchStats, 15000);
