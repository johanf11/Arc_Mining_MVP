# AWS Lightsail pool host

Primary launch path for the Arc Pool MVP. Terraform/EC2 in `infra/aws/terraform/` is kept as a secondary sketch. Decisions are logged in [`docs/DECISIONS.md`](DECISIONS.md).

Arc Pool is DATUM-first. Hosted Stratum is the on-ramp and failover, labelled **Arc-built template**.

## Size

Lightsail **$44** plan: 8 GB RAM, 2 vCPU, 160 GB SSD, 5 TB transfer. Ubuntu LTS + static IP.

Knots is **pruned** (`prune=20000`) so chain data fits on 160 GB. `txindex` is off.

DNS stays on Vercel. `datum`, `api.pool`, and `stratum` A records point at the Lightsail static IP. `pool.arcxbt.com` stays on Vercel.

## Why two ratum-prime instances

`iohzrd/ratum` v0.1.74 `SplitPolicy` has one `fee_bps` per process. There is no per-connection or per-pubkey fee. Hosted Stratum gateways also speak DATUM to ratum-prime, so a single pool process cannot charge DATUM and hosted Stratum differently.

Chosen layout on one box:

| Process | Listen | Fee source |
|---|---|---|
| Public DATUM `ratum-prime` | `0.0.0.0:23335` | schedule DATUM bps |
| Hosted `ratum-prime` | `127.0.0.1:23336` | schedule hosted Stratum bps |
| `arc-standard` gateway | `0.0.0.0:23334` | talks to hosted prime |

Both primes share the one pruned Knots node and cookie.

DATUM miners who add hosted Stratum as backup land on the hosted prime, so those failover shares pay the hosted Stratum rate.

## One Knots node, one mempool policy

Installer DATUM presets (`arc-standard`, `core-default`, `knots-filtered`, `max-fees`, custom) run on the **miner's** node. The pool host does not need a separate Knots policy for each DATUM preset.

Hosted Stratum is different: the pool builds the template. The target hosted set is `arc-standard` on `:23334` and `knots-filtered` on `:23337`. A Knots process has one mempool policy, so those two hosted presets need different template sources if their policies differ.

Phase 1 therefore hosts only `arc-standard` on the shared node. `knots-filtered` is reserved on port `23337` and needs a second Knots node (or a later host). A second pruned node is roughly another 25–40 GB disk and 1.5–2.5 GB RAM after sync; running two IBDs at once on 8 GB is tight. Do that after the first node is synced, or on a second box.

RAM/disk on the $44 plan with one pruned node, two primes, and one gateway: about 3–5 GB RAM in steady state and 30–45 GB disk. dbcache is 2048 MB.

## Fee schedule

`/etc/arc-pool/fee-schedule.json` is the dated schedule. A 15-minute timer rewrites each prime's `fee-bps` and restarts that instance when the phase changes.

- Launch month (30 days from `LAUNCH_DATE`): DATUM 0%, hosted Stratum 1.00%
- After launch month: DATUM 1.00% (owner may change `DATUM_FEE_BPS`), hosted Stratum 1.50%

`pool-server/fee_policy.py` is the source of truth for defaults, the 30-day phase boundary, and the
current/upcoming values reported by `/api/stats`.

## Market context

Comparable XBT pools treat hosted Stratum as a fallback/on-ramp, not the primary DATUM path:

- CONVOY: 1% DATUM / 2% Stratum failover
- Lazarus: 0% then 0.5% DATUM, with punitive Stratum pricing

Arc keeps DATUM cheaper than hosted Stratum after launch month, and cheaper still during launch month.

A Lazarus-style 15% hosted Stratum cap with spillover is deferred.

## Ports

See `docs/WEEKEND_LAUNCH.md`. RPC, API, stats, and hosted DATUM stay on loopback. Caddy is the only public HTTPS listener. Public mining ports are DATUM `23335` and hosted Stratum `23334`.

## Public API, CORS, and ingress token

The public telemetry origin is `https://api.pool.arcxbt.com`; Caddy exposes only `GET`/`HEAD`
requests for `/api/stats` and `/api/health`. Set `ARC_POOL_CORS_ORIGINS` to the exact deployed
frontend origins (`https://pool.arcxbt.com,https://pool-server.vercel.app`) and never `*`.

`ARC_POOL_INGEST_TOKEN` is required for `POST /api/shares`, `/api/blocks`, and `/api/tip`. If it is
unset or empty, those endpoints fail closed with HTTP 503 rather than accepting unauthenticated
writes. `setup-pool.sh` generates a 24-byte hex token when one is not supplied.
