# AGENTS.md

## Shared ArcXBT context

Before design, copy, product, or architecture work, read [github.com/johanf11/arc-brain](https://github.com/johanf11/arc-brain) (README first), and follow its [DESIGN.md](https://github.com/johanf11/arc-brain/blob/main/DESIGN.md) and [DECISIONS.md](https://github.com/johanf11/arc-brain/blob/main/DECISIONS.md). If arc-brain conflicts with the code, flag it.

## Repository Scope (`johanf11/Arc_Mining_MVP`)

- **Pool Backend (`pool-server/`)**: Lightsail provisioning (`provision-lightsail.sh`, `setup-pool.sh`), `ratum-prime` adapter (`ratum_adapter.py`), FastAPI/SQLite telemetry & maturity API (`db_logger.py`), dated fee policy (`fee_policy.py`), and systemd/Caddy configs.
- **Web Dashboard & BFF (`public/`, `api/`)**: `pool.arcxbt.com` (Vercel) static frontend + serverless BFF proxy (`api/stats.js`, `api/node-status.js`, `api/probe-stratum.js`, `api/hash-index.js`).
- **Key Docs**: [`docs/WEEKEND_LAUNCH.md`](docs/WEEKEND_LAUNCH.md), [`docs/LIGHTSAIL.md`](docs/LIGHTSAIL.md), [`docs/DECISIONS.md`](docs/DECISIONS.md), [`DESIGN.md`](DESIGN.md) (v3.0.0).

## Protocol & Security Invariants

1. **XBT Blake2b-256 & DATUM-First**: Exclusively XBT (Blake2b-256), Bitcoin Knots `29.4.3+` (`prune=20000`, `blockmaxweight=785000`, `blockreservedweight=66000`, no `txindex`), and `iohzrd/ratum` `v0.1.74`. Primary ingress is DATUM (`datum.arcxbt.com:23335`); hosted Stratum (`stratum.arcxbt.com:23334`, labelled **Arc-built template**) is the on-ramp and failover.
2. **Coinbase Maturity Period**: `25,920` blocks (~180 days nominal) active from block `979,919`.
3. **Fee Schedule (`fee_policy.py`)**: Launch month (30 days from `LAUNCH_DATE`, e.g. `2027-01-01`): DATUM `0%` (`0` bps), hosted Stratum `1.00%` (`100` bps). After launch month: DATUM `1.00%` (`100` bps), hosted Stratum `1.50%` (`150` bps). Charity stays optional and separate.
4. **Zero-Key & Loopback Isolation**: Accept only public mainnet addresses (`bc1q...`, `bc1p...`, `1...`, `3...`). Keep Knots RPC (`127.0.0.1:8332`), `ratum-prime` stats (`127.0.0.1:7153`, `7155`), hosted `ratum-prime` (`127.0.0.1:23336`), and `db_logger` (`127.0.0.1:8080`) bound to loopback.

## Verification Commands

```bash
shellcheck pool-server/*.sh client-onboarding/*.sh e2e-test/*.sh
bats e2e-test/scripts.bats
ruff check pool-server/ e2e-test/
python3 -m unittest -v e2e-test/test_suite.py
node --test e2e-test/api.test.mjs
./e2e-test/verify-flow.sh --mode mock
jq . pool-server/pool.config.example.json
```

