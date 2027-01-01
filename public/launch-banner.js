import { t } from "./i18n.js";

function feeLabel(percent) {
  const value = Number(percent);
  if (!Number.isFinite(value)) return "--";
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(2)}%`;
}

function poolFeeValues(pool) {
  const datumRaw = pool.datum_fee_percent ?? pool.pool_fee_percent;
  const hostedRaw = pool.hosted_stratum_fee_percent;
  if (datumRaw == null || hostedRaw == null) return null;
  const datum = Number(datumRaw);
  const hosted = Number(hostedRaw);
  if (!Number.isFinite(datum) || !Number.isFinite(hosted)) return null;
  return { datum, hosted };
}

export function formatPoolFees(pool = {}) {
  const values = poolFeeValues(pool);
  if (!values) return t("fee_schedule_pending");
  const datum = values.datum.toFixed(2);
  const hosted = values.hosted.toFixed(2);
  const upcoming = pool?.fee_schedule?.datum?.upcoming_percent;
  const upcomingHosted = pool?.fee_schedule?.hosted_stratum?.upcoming_percent;
  if (upcoming != null && upcomingHosted != null) {
    return `DATUM ${datum}% · hosted Stratum ${hosted}% · then ${Number(upcoming).toFixed(2)}% / ${Number(upcomingHosted).toFixed(2)}%`;
  }
  return `DATUM ${datum}% · hosted Stratum ${hosted}%`;
}

export function launchBannerText(pool = {}) {
  const values = poolFeeValues(pool);
  if (!values) return t("launch_banner_loading");
  return t("launch_banner", { datum: feeLabel(values.datum), stratum: feeLabel(values.hosted) });
}

export function renderLaunchBanner(pool = {}) {
  const el = document.getElementById("launch-banner-text");
  if (!el) return;
  el.textContent = launchBannerText(pool);
}
