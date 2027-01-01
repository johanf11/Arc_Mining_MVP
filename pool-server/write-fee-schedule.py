#!/usr/bin/env python3
"""Write /etc/arc-pool/fee-schedule.json from LAUNCH_DATE and fee env vars."""

from __future__ import annotations

import json
import os
from pathlib import Path

from fee_policy import default_schedule

path = Path(os.getenv("ARC_FEE_SCHEDULE_PATH", "/etc/arc-pool/fee-schedule.json"))
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps(default_schedule(), indent=2) + "\n", encoding="utf-8")
print(path)
