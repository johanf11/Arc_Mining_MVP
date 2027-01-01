"""Dated Arc pool fee schedule.

ratum-prime applies one `--fee-bps` to every DATUM connection on that process,
so public DATUM and hosted Stratum run as separate pool instances.

Launch month is the first `LAUNCH_MONTH_DAYS` (default 30) after `LAUNCH_DATE`:
  DATUM 0 bps, hosted Stratum 100 bps.
After launch month:
  DATUM `DATUM_FEE_BPS` (default 100), hosted Stratum `HOSTED_STRATUM_FEE_BPS`
  (default 150).

If `LAUNCH_DATE` is empty, launch-month fees stay in force and the upcoming
switch is reported as pending a launch date.
"""

from __future__ import annotations

import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

DEFAULT_SCHEDULE_PATH = "/etc/arc-pool/fee-schedule.json"


def _int_env(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    return int(raw)


def parse_instant(raw: str | None) -> datetime | None:
    text = (raw or "").strip()
    if not text or text.startswith("REPLACE_WITH_"):
        return None
    if len(text) == 10 and text[4] == "-" and text[7] == "-":
        text = f"{text}T00:00:00+00:00"
    elif text.endswith("Z"):
        text = text[:-1] + "+00:00"
    parsed = datetime.fromisoformat(text)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def fee_percent(bps: int) -> float:
    return round(bps / 100.0, 4)


def load_schedule(path: str | Path | None = None) -> dict[str, Any]:
    schedule_path = Path(path or os.getenv("ARC_FEE_SCHEDULE_PATH", DEFAULT_SCHEDULE_PATH))
    if schedule_path.is_file():
        data = json.loads(schedule_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("phases"), list):
            return data
    return default_schedule()


def default_schedule() -> dict[str, Any]:
    launch = parse_instant(os.getenv("LAUNCH_DATE", ""))
    days = _int_env("LAUNCH_MONTH_DAYS", 30)
    launch_iso = launch.isoformat().replace("+00:00", "Z") if launch else None
    standard_start = (launch + timedelta(days=days)).isoformat().replace("+00:00", "Z") if launch else None
    return {
        "launch_date": launch_iso,
        "launch_month_days": days,
        "phases": [
            {
                "id": "launch_month",
                "starts": launch_iso,
                "datum_fee_bps": _int_env("LAUNCH_DATUM_FEE_BPS", 0),
                "hosted_stratum_fee_bps": _int_env("LAUNCH_HOSTED_STRATUM_FEE_BPS", 100),
            },
            {
                "id": "standard",
                "starts": standard_start,
                "datum_fee_bps": _int_env("DATUM_FEE_BPS", 100),
                "hosted_stratum_fee_bps": _int_env("HOSTED_STRATUM_FEE_BPS", 150),
            },
        ],
    }


def _phase_start(phase: dict[str, Any]) -> datetime | None:
    return parse_instant(str(phase.get("starts") or ""))


def resolve_phases(
    schedule: dict[str, Any] | None = None,
    *,
    now: datetime | None = None,
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    data = schedule or load_schedule()
    phases = [p for p in data.get("phases", []) if isinstance(p, dict)]
    if not phases:
        phases = default_schedule()["phases"]
    current_time = now or datetime.now(UTC)
    if current_time.tzinfo is None:
        current_time = current_time.replace(tzinfo=UTC)
    current_time = current_time.astimezone(UTC)

    dated = [(p, _phase_start(p)) for p in phases]
    started = [(p, start) for p, start in dated if start is not None and start <= current_time]
    if not started:
        current = phases[0]
        upcoming = phases[1] if len(phases) > 1 else None
        return current, upcoming

    started.sort(key=lambda item: item[1])
    current = started[-1][0]
    upcoming = None
    for phase, start in dated:
        upcoming_start = _phase_start(upcoming) if upcoming else None
        if start is not None and start > current_time and (upcoming_start is None or start < upcoming_start):
            upcoming = phase
    return current, upcoming


def fee_report(
    *,
    now: datetime | None = None,
    schedule: dict[str, Any] | None = None,
) -> dict[str, Any]:
    data = schedule or load_schedule()
    current, upcoming = resolve_phases(data, now=now)
    datum_bps = int(current.get("datum_fee_bps", 0))
    hosted_bps = int(current.get("hosted_stratum_fee_bps", 100))
    upcoming_datum = int(upcoming["datum_fee_bps"]) if upcoming else None
    upcoming_hosted = int(upcoming["hosted_stratum_fee_bps"]) if upcoming else None
    launch = data.get("launch_date")
    days = int(data.get("launch_month_days") or 30)
    launch_dt = parse_instant(str(launch) if launch else "")
    launch_month_ends = (
        (launch_dt + timedelta(days=days)).isoformat().replace("+00:00", "Z") if launch_dt else None
    )
    return {
        "pool_fee_percent": fee_percent(datum_bps),
        "datum_fee_bps": datum_bps,
        "datum_fee_percent": fee_percent(datum_bps),
        "hosted_stratum_fee_bps": hosted_bps,
        "hosted_stratum_fee_percent": fee_percent(hosted_bps),
        "charity_split_percent": float(os.getenv("ARC_POOL_CHARITY_PERCENT", "0")),
        "fee_schedule": {
            "launch_date": launch,
            "launch_month_days": days,
            "launch_month_ends": launch_month_ends,
            "current_phase": current.get("id"),
            "upcoming_phase": upcoming.get("id") if upcoming else None,
            "datum": {
                "current_bps": datum_bps,
                "current_percent": fee_percent(datum_bps),
                "upcoming_bps": upcoming_datum,
                "upcoming_percent": fee_percent(upcoming_datum) if upcoming_datum is not None else None,
                "upcoming_starts": upcoming.get("starts") if upcoming else None,
            },
            "hosted_stratum": {
                "current_bps": hosted_bps,
                "current_percent": fee_percent(hosted_bps),
                "upcoming_bps": upcoming_hosted,
                "upcoming_percent": fee_percent(upcoming_hosted) if upcoming_hosted is not None else None,
                "upcoming_starts": upcoming.get("starts") if upcoming else None,
            },
            "phases": data.get("phases", []),
        },
        "stratum_endpoint": (
            f"{os.getenv('ARC_POOL_STRATUM_HOST', 'stratum.arcxbt.com')}:"
            f"{os.getenv('ARC_POOL_STRATUM_PORT', '23334')}"
        ),
        "hosted_presets": [
            {
                "id": "arc-standard",
                "label": "Arc-built template",
                "port": int(os.getenv("ARC_POOL_STRATUM_PORT", "23334")),
                "status": "phase-1",
                "template_source": "shared-pruned-knots",
            },
            {
                "id": "knots-filtered",
                "label": "Arc-built template",
                "port": int(os.getenv("ARC_POOL_STRATUM_FILTERED_PORT", "23337")),
                "status": "later-phase",
                "template_source": "requires-second-knots-node",
            },
        ],
    }


def current_fee_bps(path: str, *, now: datetime | None = None) -> int:
    report = fee_report(now=now)
    if path == "hosted_stratum":
        return int(report["hosted_stratum_fee_bps"])
    return int(report["datum_fee_bps"])


if __name__ == "__main__":
    import sys

    which = sys.argv[1] if len(sys.argv) > 1 else "report"
    if which == "datum-bps":
        print(current_fee_bps("datum"))
    elif which == "hosted-bps":
        print(current_fee_bps("hosted_stratum"))
    else:
        print(json.dumps(fee_report(), indent=2))
