---
name: arc-mining-mvp
description: Architecture, protocol constraints, build structure, and validation workflow for the ArcXBT / Arc Mining Pool MVP (XBT Blake2b-256 DATUM pool backend, laptop/VPS onboarding, and e2e verification).
---

# Arc Mining MVP — Project Context & Conventions

## Protocol & Consensus Constraints (XBT Blake2b)

- **Proof-of-Work Algorithm**: XBT uses **Blake2b-256** (not Bitcoin's double SHA-256). Upstream SHA-256 `datum_gateway` binaries will fail with `invalid-pow` / `high-hash` and must not be used unmodified.
- **Node Software**: Bitcoin Knots **29.4.3+ (Blake2b fork)** configured with `server=1` and `blockmaxweight=785000`.
- **Coinbase Maturity Lockup**: **~180 days (25,920 blocks)** active starting at block `979,919` under Bitcoin Knots `29.4.3` (superseding the temporary 45-day / 6,480-block phase from block `973,440` under `29.4.2`). All pool block trackers and tests must assert `maturity_block_height = height + 25920`.
- **Pool & Gateway Stack**: Blake2b-compatible DATUM split architecture modeled on `iohzrd/ratum` (`ratum-gateway` / `ratum-pool`) and `AwokenLazarus/Lazarus-Pool`.
- **Security & Trust Invariants**:
  - Never request, accept, store, or import private keys or wallet seeds; accept strictly public Bech32 receiving addresses (`xbt1...`).
  - Bind Knots JSON-RPC strictly to loopback (`127.0.0.1:8332`).
  - Expose local Stratum V1 on `stratum+tcp://127.0.0.1:23334` and pool DATUM server on TCP `23335` (UFW allows only `23335` and SSH `22` on pool/VPS hosts).

## Planned Repository Structure

1. `pool-server/`
   - `setup-pool.sh`: Ubuntu 22.04/24.04 server provisioning (Knots 29.4.3+ Blake2b, `bitcoin.conf`, UFW rules, `xbt-knots.service` & `xbt-pool.service` systemd units).
   - `pool.config.example.json`: RPC settings, `0.0.0.0:23335` listener, `pool_pubkey`, pool fee (e.g., 1.5%) + treasury address, charity/dev split (e.g., 0.5%), and varDiff rules.
   - `db_logger.py`: SQLite event ingestion (`shares`, `blocks` with `maturity_block_height = height + 25920`, `worker_stats` 10-minute trailing hashrate) and REST API at `http://127.0.0.1:8080/api/stats`.
2. `client-onboarding/`
   - `connect-to-pool.sh`: Cross-platform macOS (Apple Silicon & Intel) and Linux onboarding script (also supporting Phase 1 dual `--mode local` and `--mode vps` deployment workflows) with OS/arch detection, `xbt1...` Bech32 regex validation, pruned Knots 29.4.3+ setup, `ratum-gateway` + `gateway.toml` configuration, and MiningRigRentals/NiceHash/ASIC routing instructions.
3. `e2e-test/`
   - `verify-flow.sh`: 5-stage diagnostic harness covering (1) Knots RPC & sync status, (2) DATUM handshake on `23335`, (3) mock Blake2b block template coinbase split verification (miner + pool fee + charity wallet), (4) synthetic Stratum share submission/forwarding, and (5) `db_logger` API & `height + 25920` maturity countdown verification.
4. `AI-SETUP-PROMPT.md`
   - Standalone prompt enabling non-technical miners to run laptop onboarding safely through an AI assistant without exposing private keys.

## Verification & Linting Commands

- Shell linting: `shellcheck pool-server/*.sh client-onboarding/*.sh e2e-test/*.sh`
- Shell unit/integration tests: `bats e2e-test/`
- Python linting & tests: `ruff check pool-server/ e2e-test/` and `python3 -m unittest -v e2e-test/test_suite.py`
- JSON config validation: `jq . pool-server/pool.config.example.json`

## Brand & Design System (`DESIGN.md`)

- Follow root `DESIGN.md` (v2.0.0) as the single source of truth for all UI, CSS tokens, typography (`Plus Jakarta Sans` + `IBM Plex Mono` with `tabular-nums`), and microcopy.
- Use **Crisp Fintech Daylight** (`#F8F7F4` canvas, `#F1EFEA` surface, `#FFFFFF` cards, `#E2DFD7` borders) by default and **Studio Carbon** (`#0C0D0F` / `#1B1E23` / `#2A2F37`) for dark telemetry mode, with **Baton Orange (`#FF5700`)** as the sole accent.
- Avoid prohibited terms (`Crypto`, `APY`, `Passive Income`, `Gas Fee`, `Cloud Mining Contract`, `Payout Lockup`); use `XBT`/`Bitcoin`, `Dedicated Cloud Node`/`Single-Tenant Cloud Instance`, `Block Template Sovereignty`, and `Coinbase Maturity Period`.
