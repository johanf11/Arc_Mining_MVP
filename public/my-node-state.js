/**
 * Pure state-machine helpers for /my-node readiness, Safe-to-Rent gating,
 * and active vs. stale hashrate reporting.
 *
 * Shared between public/my-node.js (browser) and e2e-test/api.test.mjs (Node tests).
 */

export const DEFAULT_SOLO_SHARE_STALE_SEC = 180;

export function computeMiningActivityState({
  nodeData,
  poolStats,
  nowMs = Date.now(),
  staleThresholdSec = DEFAULT_SOLO_SHARE_STALE_SEC,
}) {
  if (nodeData?.stale) {
    return {
      isSoloNode: nodeData?.gateway?.pool_mode === "solo",
      displayThs: 0,
      poolThs: 0,
      poolShares: 0,
      soloThs: 0,
      effectiveSoloThs: 0,
      soloAccepted: 0,
      soloRejected: 0,
      shareAge: null,
      isRecentlyActive: false,
      isSoloStale: false,
      hasSoloActive: false,
      hasPoolActive: false,
      hasHandshake: false,
      hasJob: false,
      isActivelyMining: false,
    };
  }

  const mining = nodeData?.mining || {};
  const isSoloNode = nodeData?.gateway?.pool_mode === "solo";
  const workers = Array.isArray(poolStats?.workers) ? poolStats.workers : [];

  const poolThs = workers.reduce((sum, w) => sum + Number(w.hashrate_ths || 0), 0);
  const countedShares = workers.reduce(
    (sum, w) => sum + (w.valid_shares_10m == null ? 0 : Number(w.valid_shares_10m || 0)),
    0
  );
  const poolShares =
    countedShares > 0
      ? countedShares
      : Number(poolStats?.pool?.window_shares || poolStats?.pool?.valid_shares_10m || 0);

  const soloThs = Number(mining.hashrate_ths_realtime || 0);
  const recentNonZeroThs = Number(mining.last_nonzero_hashrate_ths || 0);
  const soloAccepted = Number(mining.accepted_shares_total || 0);
  const soloRejected = Number(mining.rejected_stale_shares || 0);

  let shareAge = mining.last_share_age_sec != null ? Number(mining.last_share_age_sec) : null;
  if (shareAge == null && mining.last_active_at) {
    const activeTs = Date.parse(mining.last_active_at);
    if (Number.isFinite(activeTs)) {
      shareAge = Math.max(0, Math.floor((nowMs - activeTs) / 1000));
    }
  }

  const hasRealSoloSession = soloAccepted > 0 || recentNonZeroThs > 0 || soloThs > 0;
  const isRecentlyActive =
    Boolean(mining.last_active_at) &&
    hasRealSoloSession &&
    (shareAge == null || shareAge <= staleThresholdSec);
  const isSoloStale =
    Boolean(mining.last_active_at) &&
    hasRealSoloSession &&
    shareAge != null &&
    shareAge > staleThresholdSec;

  const effectiveSoloThs = soloThs > 0 ? soloThs : isRecentlyActive ? recentNonZeroThs : 0;
  const hasSoloActive =
    !isSoloStale &&
    (soloThs > 0 || (isRecentlyActive && (recentNonZeroThs > 0 || soloAccepted > 0)));
  const hasPoolActive = poolThs > 0 || poolShares > 0;
  const hasHandshake = Boolean(mining.handshake_at || mining.last_job_at || hasSoloActive);
  const hasJob = Boolean(mining.last_job_at || hasSoloActive);

  const displayThs = isSoloNode || hasSoloActive ? Math.max(effectiveSoloThs, poolThs) : poolThs;
  const isActivelyMining =
    !isSoloStale &&
    ((hasSoloActive && (displayThs > 0 || soloAccepted > 0)) || hasPoolActive);

  return {
    isSoloNode,
    displayThs,
    poolThs,
    poolShares,
    soloThs,
    effectiveSoloThs,
    soloAccepted,
    soloRejected,
    shareAge,
    isRecentlyActive,
    isSoloStale,
    hasSoloActive,
    hasPoolActive,
    hasHandshake,
    hasJob,
    isActivelyMining,
  };
}

export function computeHeroReadinessState({
  nodeData,
  activityState,
  safeToRent,
  selectedNodeMode = "solo",
}) {
  const node = nodeData?.node || {};
  const gw = nodeData?.gateway || {};

  if (nodeData?.stale) {
    return {
      tone: "amber",
      kind: "offline",
    };
  }
  if (!node.running || !gw.running) {
    return {
      tone: "red",
      kind: "attention",
    };
  }
  if (!node.synced) {
    return {
      tone: "amber",
      kind: "syncing",
    };
  }
  if (activityState?.isSoloStale) {
    return {
      tone: "amber",
      kind: "stale_rig",
    };
  }
  if (activityState?.isActivelyMining) {
    return {
      tone: "green",
      kind: "mining",
    };
  }
  const requiresGate3 = selectedNodeMode === "solo" || selectedNodeMode === "custom";
  if (requiresGate3 && !safeToRent?.gate3) {
    return {
      tone: "amber",
      kind: "local_only_or_unverified",
    };
  }
  return {
    tone: "green",
    kind: "ready",
  };
}

export function detectTunnelMismatch({ hostIsLocalOnly, stratum, services }) {
  if (hostIsLocalOnly) return false;
  if (!stratum?.public_host) return false;
  return services?.tunnel === "stopped";
}
