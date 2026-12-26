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
| [`pool-server/`](pool-server/) | Ubuntu 22.04/24.04 provisioning (`setup-pool.sh`), `pool.config.example.json`, Blake2b-256 PoW helpers (`xbt_pow.py`), FastAPI + SQLite WAL telemetry & maturity API (`db_logger.py`), and `Dockerfile`/`docker-compose.yml`. |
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
shellcheck pool-server/setup-pool.sh client-onboarding/connect-to-pool.sh e2e-test/verify-flow.sh
ruff check pool-server/ e2e-test/
```

## Hosting Portability: Vercel → AWS

- **Rapid Prototyping (Vercel)**: Connect this repo to Vercel. Root `vercel.json` serves `public/` and routes `/api/stats` through `api/stats.js` (shows `PROTOTYPE MODE` until `POOL_API_URL` is configured to point at your AWS pool backend).
- **Foundational Cloud (AWS)**: Deploy stateful XBT Knots 29.4.3+ (Blake2b-256), TCP `23335` DATUM pool server, and `db_logger.py` via `infra/aws/terraform/` (EC2 + encrypted gp3 EBS + SSM Session Manager, RPC `8332` never exposed). Transfer `public/` off Vercel anytime via **AWS Amplify** (`amplify.yml`), **S3 + CloudFront** (`enable_static_web_cdn = true`), or **AWS ECS/EC2** (`infra/aws/docker-compose.aws.yml`). See [`infra/README.md`](infra/README.md) for full details.
