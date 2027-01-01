import { t } from "./i18n.js";

function feeLabel(percent) {
  const value = Number(percent);
  if (!Number.isFinite(value)) return "--";
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(2)}%`;
}

export function launchBannerText(pool = {}) {
  const datum = feeLabel(pool.datum_fee_percent ?? pool.pool_fee_percent ?? 0);
  const stratum = feeLabel(pool.hosted_stratum_fee_percent ?? 1);
  return t("launch_banner", { datum, stratum });
}

export function renderLaunchBanner(pool = {}) {
  const el = document.getElementById("launch-banner-text");
  if (!el) return;
  el.textContent = launchBannerText(pool);
}
