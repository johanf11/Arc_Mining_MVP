# Arc Mining Pool MVP (`Arc_Mining_MVP`)

Open-source **XBT (Blake2b-256)** mining pool backend. Arc Pool is **DATUM-first** and meant to be easy for anyone to join. Hosted Stratum is the on-ramp and failover, labelled **Arc-built template**.

The repo also includes a laptop and single-tenant cloud node onboarding toolkit, a 5-stage E2E verification harness, and a dashboard that prototypes on Vercel. The weekend pool host is one AWS Lightsail instance. See [`docs/WEEKEND_LAUNCH.md`](docs/WEEKEND_LAUNCH.md) and [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Protocol & Consensus Guardrails

- **Algorithm**: XBT uses the **Blake2b-256** Proof-of-Work algorithm exclusively.
- **Primary template path**: **DATUM** (`datum+tcp://datum.arcxbt.com:23335`). The miner's node constructs its own block template and controls transaction inclusion.
- **Hosted Stratum**: on-ramp and failover on `stratum.arcxbt.com`, labelled **Arc-built template**. Failover shares are billed at the hosted Stratum rate.
- **Node Software**: **Bitcoin Knots 29.4.3.knots20260508** (Blake2b-256) with `server=1`, `prune=20000`, no `txindex`, `blockmaxweight=785000`, and strictly loopback-bound JSON-RPC (`127.0.0.1:8332`).
- **Coinbase Maturity Period**: **~180 days (25,920 blocks)** active starting at block `979,919` under Knots `29.4.3+`.
- **Zero-Key Trust Model**: Client onboarding accepts strictly public receiving addresses (`bc1q...`, `bc1p...`, `1...`, or `3...`) and never requests or touches private keys or wallet seeds.

## Fees

`pool-server/fee_policy.py` is the source of truth. `/api/stats` reports the current and upcoming
DATUM and hosted Stratum rates, and the dashboard renders those values instead of hardcoding a phase.

Launch month is the first 30 days after `LAUNCH_DATE`:

- DATUM: **0%**
- Hosted Stratum: **1.00%**

After launch month:

- DATUM: **1.00%** by default (`DATUM_FEE_BPS`)
- Hosted Stratum: **1.50%**

Charity is optional and separate. A Lazarus-style 15% hosted Stratum cap with spillover is deferred.

## Template presets

Installer DATUM presets: `arc-standard` (default), `core-default`, `knots-filtered`, `max-fees`, plus custom.

Hosted Stratum starts with `arc-standard` (`:23334`) and `knots-filtered` (`:23337`), subject to what one Knots node can serve. One Knots process has one mempool policy, so this weekend host starts `arc-standard` and reserves `knots-filtered` until a second node can serve a distinct policy.

## Repository Structure

| Directory / File | Purpose |
| :--- | :--- |
| [`pool-server/`](pool-server/) | Lightsail/Ubuntu provisioning (`provision-lightsail.sh`, `setup-pool.sh`), pruned Knots + dual `ratum-prime` v0.1.74, hosted `arc-standard` gateway, Caddy TLS, dated fee schedule, FastAPI telemetry (`db_logger.py` + `ratum_adapter.py` + `fee_policy.py`), and Docker files. |
| [`docs/WEEKEND_LAUNCH.md`](docs/WEEKEND_LAUNCH.md) | Owner checklist for standing up the pool on one Lightsail instance. |
| [`docs/LIGHTSAIL.md`](docs/LIGHTSAIL.md) | Host architecture, dual-prime fee split, and one-node mempool constraint. |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Dated owner decisions for positioning, fees, presets, failover, host/DNS, and deferred work. |
| [`client-onboarding/`](client-onboarding/) | Cross-platform macOS (Apple Silicon & Intel) and Linux script (`connect-to-pool.sh` supporting `--mode local` and `--mode vps`), `gateway.toml.example`, and resource-throttled `docker-compose.local.yml`. |
| [`e2e-test/`](e2e-test/) | 5-stage diagnostic harness (`verify-flow.sh` in `--mode mock` or `--mode live`), `mock_harness.py`, `unittest` suite (`test_suite.py`), and `bats` shell tests (`scripts.bats`). |
| [`AI-SETUP-PROMPT.md`](AI-SETUP-PROMPT.md) | Copy-paste onboarding prompt for non-technical miners using ChatGPT, Claude, Gemini, or Cursor. |
| [`public/`](public/) & [`api/stats.js`](api/stats.js) | Brand-consistent ArcXBT static pool dashboard ([`DESIGN.md`](DESIGN.md)) & interactive onboarding command generator with Vercel BFF proxy (`vercel.json`) and AWS Amplify (`amplify.yml`) / Nginx container (`web/Dockerfile`). |
| [`infra/`](infra/) | Foundational AWS Terraform IaC (`infra/aws/terraform/`), production AWS Docker Compose (`infra/aws/docker-compose.aws.yml`), and Vercel dashboard plus Lightsail pool guide ([`infra/README.md`](infra/README.md)). |

## Quick Start & Verification

```bash
# 1. Run the 5-stage E2E verification harness (self-contained mock mode)
./e2e-test/verify-flow.sh --mode mock

# 2. Run Python unit & live FastAPI integration tests
python3 -m unittest -v e2e-test/test_suite.py

# 3. Run shell & Vercel BFF tests
bats e2e-test/scripts.bats

# 4. Lint all scripts and Python code
shellcheck pool-server/*.sh client-onboarding/connect-to-pool.sh e2e-test/verify-flow.sh
ruff check pool-server/ e2e-test/
```

## Hosting Portability: Vercel dashboard + Lightsail pool

- **Dashboard (Vercel)**: `pool.arcxbt.com` stays on Vercel. Set `POOL_API_URL=https://api.pool.arcxbt.com` and `ALLOW_PROTOTYPE_FALLBACK=false` after the Lightsail API is up.
- **CORS (Lightsail)**: keep `ARC_POOL_CORS_ORIGINS` limited to exact deployed frontend origins (`https://pool.arcxbt.com,https://pool-server.vercel.app`); wildcard `*` is rejected.
- **DNS (Vercel)**: `datum`, `api.pool`, and `stratum` A records point at the Lightsail static IP.
- **Pool host (Lightsail $44 plan, primary)**: follow [`docs/WEEKEND_LAUNCH.md`](docs/WEEKEND_LAUNCH.md). One Ubuntu instance runs pruned Knots (`prune=20000`, no `txindex`), public DATUM `ratum-prime`, hosted Stratum, the telemetry API, and Caddy.
- **EC2/Terraform (secondary)**: [`infra/aws/terraform/`](infra/aws/terraform/) is kept but is not the weekend launch path.
