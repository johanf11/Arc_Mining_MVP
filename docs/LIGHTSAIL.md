# AWS Lightsail pool host

Primary launch path for the Arc Pool MVP. Terraform/EC2 in `infra/aws/terraform/` is kept as a secondary sketch.

## Size

Lightsail **$44** plan: 8 GB RAM, 2 vCPU, 160 GB SSD, 5 TB transfer. Ubuntu LTS + static IP.

Knots is **pruned** (`prune=20000`) so chain data fits on 160 GB. `txindex` is off.

## ratum-prime and pruning

Verified against `iohzrd/ratum` v0.1.74:

- Tip / template path: `getblockchaininfo`, `waitforblockheight`, `getblocktemplate`, `submitblock`, `getmininginfo`
- Confirmations: `getblockheader` (headers stay on a pruned node)
- Coinbase reads: `getblock` + `getrawtransaction` **with the block hash** (no `txindex`)
- `/block.json` needs the full block, so it only works for blocks still inside the prune window

Core pool operation does not need an unpruned node. Old `/block.json` lookups can 404 after prune.

## Build

Release `v0.1.74` publishes **gateway** tarballs only. The provisioner clones tag `v0.1.74`, checks commit `b9ea9f605eba9ba5c7642aff1ceafa5ce4b8f62d`, and builds `ratum-prime` with `cargo build --release --locked`.

## Ports

See `docs/WEEKEND_LAUNCH.md`. RPC, API, and stats stay on loopback. Caddy is the only public HTTPS listener.
