---
name: arc-mining-mvp
description: Architecture, protocol constraints, build structure, and validation workflow for the ArcXBT / Arc Mining Pool MVP (XBT Blake2b-256 DATUM pool backend, laptop/VPS onboarding, and e2e verification).
---

# Arc Mining MVP — Project Context & Conventions

## Protocol & Consensus Constraints (XBT Blake2b-256 DATUM)

- **Network & Asset**: Exclusively **XBT** (never BTC).
- **Proof-of-Work Algorithm**: Exclusively **Blake2b-256** (remove all SHA-256 references; verify releases/installers with BLAKE2b-256).
- **Block Template Protocol**: Exclusively **DATUM** (`datum+tcp://`) for decentralized local block-template construction (never Stratum).
- **Node Software**: **XBT Knots 29.4.3+ (Blake2b-256)** configured with `server=1` and `blockmaxweight=785000`.
- **Coinbase Maturity Period**: **~180 days (25,920 blocks)** active starting at block `979,919` under XBT Knots `29.4.3+`. All pool block trackers and tests must assert `maturity_block_height = height + 25920`.
- **Pool & Gateway Stack**: Blake2b-256 DATUM split architecture (`ratum-gateway` / `ratum-pool`).
- **Security & Trust Invariants**:
  - Never request, accept, store, or import private keys or wallet seeds; accept strictly public Bech32 receiving addresses (`xbt1...`).
  - Bind XBT Knots JSON-RPC strictly to loopback (`127.0.0.1:8332`).
  - Expose local DATUM gateway on `datum+tcp://127.0.0.1:23334` and pool DATUM server on TCP `23335` (UFW allows only `23335` and SSH `22` on pool/VPS hosts).

## Repository Structure

1. `pool-server/` — `setup-pool.sh`, `pool.config.example.json`, `xbt_pow.py`, `db_logger.py`, `Dockerfile`, `docker-compose.yml`.
2. `client-onboarding/` — `connect-to-pool.sh`, `gateway.toml.example`, `docker-compose.local.yml`.
3. `e2e-test/` — `verify-flow.sh`, `mock_harness.py`, `test_suite.py`, `scripts.bats`.
4. `AI-SETUP-PROMPT.md` — Standalone onboarding prompt for AI coding assistants.
5. `public/` & `api/stats.js` — Brand-consistent ArcXBT web console & Vercel/AWS BFF proxy.
6. `infra/` — Foundational AWS Terraform IaC, AWS Docker Compose, and Vercel → AWS transfer guide.

## Verification & Linting Commands

- Shell linting: `shellcheck pool-server/*.sh client-onboarding/*.sh e2e-test/*.sh`
- Shell unit/integration tests: `bats e2e-test/`
- Python linting & tests: `ruff check pool-server/ e2e-test/` and `python3 -m unittest -v e2e-test/test_suite.py`
- Full 5-stage E2E check: `./e2e-test/verify-flow.sh --mode mock`
- JSON config validation: `jq . pool-server/pool.config.example.json`

## Brand & Design System (`DESIGN.md`)

- Follow root `DESIGN.md` (v2.1.0) as the single source of truth for all UI, CSS tokens, typography (`Plus Jakarta Sans` + `IBM Plex Mono` with `tabular-nums`), and microcopy.
- Use **Crisp Fintech Daylight** (`#F8F7F4` canvas, `#F1EFEA` surface, `#FFFFFF` cards, `#E2DFD7` borders) by default and **Studio Carbon** (`#0C0D0F` / `#1B1E23` / `#2A2F37`) for dark telemetry mode, with **Baton Orange (`#FF5700`)** as the sole accent.
- Avoid prohibited terms (`Crypto`, `APY`, `Passive Income`, `Gas Fee`, `Cloud Mining Contract`, `Payout Lockup`, `SHA-256`, `Stratum`, `BTC`).
