# Arc Mining Pool MVP (`Arc_Mining_MVP`)

Open-source sovereign **XBT (Blake2b-256)** **DATUM** mining pool backend, cross-platform laptop & single-tenant cloud node onboarding toolkit, 5-stage E2E verification harness, and cloud-portable web dashboard designed for **rapid prototyping on Vercel** and **long-term foundational hosting on AWS**.

## Protocol & Consensus Guardrails

- **Algorithm**: XBT uses the **Blake2b-256** Proof-of-Work algorithm exclusively.
- **Template Protocol**: **DATUM** decentralized block templates (`datum+tcp://`) — your node constructs its own block template and controls transaction inclusion.
- **Node Software**: **XBT Knots 29.4.3+ (Blake2b-256)** with `server=1`, `blockmaxweight=785000`, and strictly loopback-bound JSON-RPC (`127.0.0.1:8332`).
- **Coinbase Maturity Period**: **~180 days (25,920 blocks)** active starting at block `979,919` under XBT Knots `29.4.3+`.
- **Zero-Key Trust Model**: Client onboarding accepts strictly public XBT Bech32 receiving addresses (`xbt1...`) and never requests or touches private keys or wallet seeds.

## Repository Structure

| Directory / File | Purpose |
| :--- | :--- |
| [`pool-server/`](pool-server/) | Lightsail/Ubuntu provisioning (`provision-lightsail.sh`, `setup-pool.sh`), Knots + `ratum-prime` v0.1.74, Caddy TLS, `pool.config.example.json`, Blake2b-256 helpers (`xbt_pow.py`), FastAPI telemetry (`db_logger.py` + `ratum_adapter.py`), and Docker files. |
| [`docs/WEEKEND_LAUNCH.md`](docs/WEEKEND_LAUNCH.md) | Owner checklist for standing up the pool on one Lightsail instance. |
| [`client-onboarding/`](client-onboarding/) | Cross-platform macOS (Apple Silicon & Intel) and Linux script (`connect-to-pool.sh` supporting `--mode local` and `--mode vps`), `gateway.toml.example`, and resource-throttled `docker-compose.local.yml`. |
| [`e2e-test/`](e2e-test/) | 5-stage diagnostic harness (`verify-flow.sh` in `--mode mock` or `--mode live`), `mock_harness.py`, `unittest` suite (`test_suite.py`), and `bats` shell tests (`scripts.bats`). |
| [`AI-SETUP-PROMPT.md`](AI-SETUP-PROMPT.md) | Copy-paste onboarding prompt for non-technical miners using ChatGPT, Claude, Gemini, or Cursor. |
| [`public/`](public/) & [`api/stats.js`](api/stats.js) | Brand-consistent ArcXBT static pool dashboard ([`DESIGN.md`](DESIGN.md)) & interactive onboarding command generator with Vercel BFF proxy (`vercel.json`) and AWS Amplify (`amplify.yml`) / Nginx container (`web/Dockerfile`). |
| [`infra/`](infra/) | Foundational AWS Terraform IaC (`infra/aws/terraform/`), production AWS Docker Compose (`infra/aws/docker-compose.aws.yml`), and Vercel → AWS transfer guide ([`infra/README.md`](infra/README.md)). |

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

## Hosting Portability: Vercel → AWS

- **Dashboard (Vercel)**: `pool.arcxbt.com` stays on Vercel. Set `POOL_API_URL=https://api.pool.arcxbt.com` and `ALLOW_PROTOTYPE_FALLBACK=false` after the Lightsail API is up.
- **Pool host (Lightsail, primary)**: follow [`docs/WEEKEND_LAUNCH.md`](docs/WEEKEND_LAUNCH.md). One Ubuntu instance runs pruned Knots, `ratum-prime`, the telemetry API, and Caddy.
- **EC2/Terraform (secondary)**: [`infra/aws/terraform/`](infra/aws/terraform/) is kept but is not the weekend launch path.
