# AWS Lightsail pool host

Primary launch path for the Arc Pool MVP. Terraform/EC2 in `infra/aws/terraform/` is kept as a secondary sketch.

## Size

Lightsail **$44** plan: 8 GB RAM, 2 vCPU, 160 GB SSD, 5 TB transfer. Ubuntu LTS + static IP.

Knots is **pruned** (`prune=20000`) so chain data fits on 160 GB. `txindex` is off.

## Why two ratum-prime instances

`iohzrd/ratum` v0.1.74 `SplitPolicy` has one `fee_bps` per process. There is no per-connection or per-pubkey fee. Hosted Stratum gateways also speak DATUM to ratum-prime, so a single pool process cannot charge DATUM and hosted Stratum differently.

Chosen layout on one box:

| Process | Listen | Fee source |
|---|---|---|
| Public DATUM `ratum-prime` | `0.0.0.0:23335` | schedule DATUM bps |
| Hosted `ratum-prime` | `127.0.0.1:23336` | schedule hosted Stratum bps |
| `arc-standard` gateway | `0.0.0.0:23334` | talks to hosted prime |

Both primes share the one pruned Knots node and cookie.

## One Knots node, one mempool policy

A Knots process has one mempool policy. `arc-standard` and `knots-filtered` need different template sources if their policies differ. Phase 1 therefore hosts only `arc-standard` on the shared node.

`knots-filtered` is reserved on port `23337` and needs a second Knots node (or a later host). A second pruned node is roughly another 25–40 GB disk and 1.5–2.5 GB RAM after sync; running two IBDs at once on 8 GB is tight. Do that after the first node is synced, or on a second box.

RAM/disk on the $44 plan with one pruned node, two primes, and one gateway: about 3–5 GB RAM in steady state and 30–45 GB disk. dbcache is 2048 MB.

## Fee schedule

`/etc/arc-pool/fee-schedule.json` is the dated schedule. A 15-minute timer rewrites each prime's `fee-bps` and restarts that instance when the phase changes.

- Launch month (30 days from `LAUNCH_DATE`): DATUM 0%, hosted Stratum 1.00%
- After launch month: DATUM 1.00% (owner may change `DATUM_FEE_BPS`), hosted Stratum 1.50%

## Market context

Comparable XBT pools treat hosted Stratum as a fallback/on-ramp, not the primary DATUM path:

- CONVOY: 1% DATUM / 2% Stratum failover
- Lazarus: 0% then 0.5% DATUM, with punitive Stratum pricing

Arc keeps DATUM cheaper than hosted Stratum after launch month, and cheaper still during launch month.

## Ports

See `docs/WEEKEND_LAUNCH.md`. RPC, API, stats, and hosted DATUM stay on loopback. Caddy is the only public HTTPS listener.
