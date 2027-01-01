# Weekend launch checklist (owner)

This is the short list of steps a human must do. Everything else is in `pool-server/provision-lightsail.sh`.

Target: one AWS Lightsail Linux instance, Ubuntu LTS, **$44 plan** (8 GB RAM, 2 vCPU, 160 GB SSD, 5 TB transfer), plus a static IP.

Do **not** merge the launch PR until you have reviewed it. Do **not** paste private keys or seed phrases anywhere.

Time estimates are wall-clock, including waiting.

## Fee schedule

Launch month is the first 30 days after `LAUNCH_DATE`:

- DATUM miners: **0%**
- Hosted Stratum: **1.00%**

After launch month:

- DATUM: **1.00%** by default (`DATUM_FEE_BPS=100`; you can change this later)
- Hosted Stratum: **1.50%**

The switch is automatic from `/etc/arc-pool/fee-schedule.json`. `/api/stats` reports current and upcoming fees per path.

Hosted Stratum is an on-ramp/fallback. Comparable XBT pools do the same: CONVOY charges 1% DATUM and 2% Stratum failover; Lazarus moved DATUM from 0% to 0.5% and prices Stratum punitively.

Charity stays optional and separate. It is not added on top of these fees.

---

## 0. Before you start (15–30 min)

Have these ready:

- AWS account with billing alarm
- Access to Vercel DNS for `arcxbt.com` (nameservers are `ns1.vercel-dns.com` / `ns2.vercel-dns.com`)
- Access to the Vercel project that serves `pool.arcxbt.com`
- A **public** mainnet receiving address you control (`bc1q...`, `bc1p...`, `1...`, or `3...`) for pool fee payouts
- An email address for Let's Encrypt
- The calendar date you want as `LAUNCH_DATE` (the 30-day clock starts then)

---

## 1. Create the Lightsail instance and static IP (15 min)

1. Lightsail → Create instance
2. Platform: **Linux/Unix**
3. Blueprint: **Ubuntu 24.04 LTS** (22.04 also works)
4. Plan: **$44** (8 GB RAM, 2 vCPU, 160 GB SSD)
5. Name: `arc-pool`
6. Create
7. Networking → Create static IP → attach it to `arc-pool`
8. Write down the static IP. Example placeholder: `LIGHTSAIL_STATIC_IP`

SSH in (Lightsail browser SSH is fine):

```bash
whoami
# expected: ubuntu
sudo -n true && echo ROOT_OK
```

---

## 2. Lightsail firewall (5 min)

Instance → Networking → IPv4 Firewall. Allow only:

| Port | Why |
|---|---|
| 22/tcp | SSH |
| 80/tcp | Let's Encrypt |
| 443/tcp | `https://api.pool.arcxbt.com` |
| 23335/tcp | DATUM pool |
| 23334/tcp | Hosted Stratum `arc-standard` |
| 8333/tcp | Knots P2P (recommended) |

Do **not** open 8332, 8080, 7153, 23336, 7155, or 23337.

`knots-filtered` is reserved for a later phase. One Knots node cannot serve two mempool policies. See `docs/LIGHTSAIL.md`.

---

## 3. Create the pool payout address (10 min)

In a wallet you control, create a **new receiving address**. Copy only the public address.

You will put it in `PAYOUT_ADDRESS`. Never paste a private key.

---

## 4. DNS records (10 min, then wait up to 30 min)

DNS is on Vercel. Keep `pool.arcxbt.com` on Vercel.

In Vercel → Domains → `arcxbt.com` → DNS records:

1. Delete the current records that send `datum.arcxbt.com` and `api.pool.arcxbt.com` to Vercel.
2. Add:

| Name | Type | Value |
|---|---|---|
| `datum` | A | `LIGHTSAIL_STATIC_IP` |
| `api.pool` | A | `LIGHTSAIL_STATIC_IP` |
| `stratum` | A | `LIGHTSAIL_STATIC_IP` |

Leave `pool` pointing at Vercel.

Check:

```bash
dig +short datum.arcxbt.com A
dig +short api.pool.arcxbt.com A
dig +short stratum.arcxbt.com A
dig +short pool.arcxbt.com A
```

Expected: the first three print `LIGHTSAIL_STATIC_IP`. `pool.arcxbt.com` still prints Vercel addresses (`64.29.17.x` / `216.198.79.x`).

**Blocked on DNS:** Caddy cannot get a Let's Encrypt certificate until `api.pool.arcxbt.com` resolves to the instance.

---

## 5. Copy the repo and fill the env file (10 min)

On the instance:

```bash
sudo apt-get update -qq
sudo apt-get install -y git
git clone https://github.com/johanf11/Arc_Mining_MVP.git
cd Arc_Mining_MVP
git checkout cursor/lightsail-weekend-launch-ca31   # or main after merge
cp pool-server/lightsail.env.example pool-server/lightsail.env
nano pool-server/lightsail.env
```

Set:

- `PAYOUT_ADDRESS=` your public address
- `LE_EMAIL=` your email
- `LAUNCH_DATE=` the UTC date the 30-day launch month starts, for example `2027-01-04`
- leave `CHARITY_ADDRESS=` blank unless you decided otherwise
- leave `DATUM_FEE_BPS=100` unless you want a different standing DATUM fee after launch month

The provision script refuses to start if `PAYOUT_ADDRESS` or `LE_EMAIL` is still a placeholder.

---

## 6. Run the provision script (20–40 min, plus compile)

```bash
cd ~/Arc_Mining_MVP
sudo bash pool-server/provision-lightsail.sh --env pool-server/lightsail.env
```

Expected near the end:

```text
[setup-pool] Pool server provisioning complete.
[setup-pool]   DATUM TCP ingress : 0.0.0.0:23335
[setup-pool]   Hosted Stratum    : 0.0.0.0:23334 (arc-standard, Arc-built template)
[setup-pool]   Knots JSON-RPC    : 127.0.0.1:8332 (loopback only)
```

If `PAYOUT_ADDRESS` was set, it also prints the public DATUM 128-hex pool pubkey.

This step starts Knots IBD immediately. Safe to rerun.

---

## 7. Wait for sync (**blocked on IBD**, often many hours)

Pruned IBD still downloads and verifies the chain, then deletes old blocks. On this plan, expect several hours; overnight is normal.

Watch:

```bash
sudo bash /opt/arc-pool/health-check.sh
sudo -u arcpool /usr/local/bin/bitcoin-cli -datadir=/var/lib/arc-pool/knots -conf=/var/lib/arc-pool/knots/bitcoin.conf getblockchaininfo
```

Expected while syncing: `"initialblockdownload": true` and `verificationprogress` climbing toward `1`.

**Blocked on sync:**

- first real DATUM miner handshake
- hosted Stratum jobs
- live dashboard stats
- installer test against `datum.arcxbt.com:23335`

You can still do DNS, Vercel env, and pubkey copy while IBD runs.

When IBD finishes, if the pool did not start earlier:

```bash
sudo systemctl restart arc-ratum-prime arc-ratum-prime-hosted arc-gateway-standard
sudo bash /opt/arc-pool/print-pool-pubkey.sh
```

---

## 8. Back up both `ratum-prime.key` files (5 min)

```bash
sudo cat /var/lib/arc-pool/ratum/ratum-prime.key
sudo cat /var/lib/arc-pool/ratum-hosted/ratum-prime.key
```

Copy both files offline. The public DATUM key is the one the installer pins. The hosted key is used only by the local gateway.

Then print the public DATUM key only:

```bash
sudo bash /opt/arc-pool/print-pool-pubkey.sh
# expected: 128 hex characters
```

---

## 9. Copy the pubkey into the installer (blocked until step 8)

In the installer repo:

- `config/pools.json` → `profiles.arc_primary.pool_pubkey` is still a placeholder
- installer fee copy still needs to match this schedule
- `docs/specs/template-presets.md` was not on `main` when this PR was updated; align `arc-standard` / `knots-filtered` names there when that spec lands

Ship a new installer release after the real pubkey is published. Until then, a tester can pass `--pool-pubkey <128-hex>` by hand.

---

## 10. Vercel env vars (10 min)

Vercel project for the pool dashboard (`pool.arcxbt.com` / `pool-server.vercel.app`):

| Name | Value |
|---|---|
| `POOL_API_URL` | `https://api.pool.arcxbt.com` |
| `ALLOW_PROTOTYPE_FALLBACK` | `false` |
| `LAUNCH_DATE` | same date as the pool host |
| `DATUM_FEE_BPS` | `100` |
| `HOSTED_STRATUM_FEE_BPS` | `150` |
| `ARC_POOL_CHARITY_PERCENT` | `0` |
| `ARC_POOL_DATUM_HOST` | `datum.arcxbt.com` |
| `ARC_POOL_STRATUM_HOST` | `stratum.arcxbt.com` |
| `REDIS_URL` **or** `KV_REST_API_URL` + `KV_REST_API_TOKEN` | required for `/my-node` pairing |

Redeploy after saving.

Check:

```bash
curl -fsS https://api.pool.arcxbt.com/api/health
curl -fsS https://pool.arcxbt.com/api/stats | jq '{mode, fees: .pool.fee_schedule, datum: .pool.datum_fee_percent, hosted: .pool.hosted_stratum_fee_percent}'
```

Expected during launch month: DATUM `0`, hosted Stratum `1`, upcoming `1` / `1.5`.

**Blocked on sync / pool start:** live stats stay empty or the API may 502 until ratum-prime is running.

---

## 11. First test miner (**blocked on sync + pubkey**)

DATUM laptop path, after the installer has the real pubkey (or with `--pool-pubkey`):

```bash
curl -fsSL https://github.com/buildquietly11/arc-node-installer/releases/latest/download/install.sh | bash -s -- --address YOUR_BC1_ADDRESS --pool-pubkey POOL_PUBKEY_128_HEX
```

Hosted Stratum on-ramp (MRR / ASICs), after sync:

```text
stratum+tcp://stratum.arcxbt.com:23334
worker: YOUR_BC1_ADDRESS.worker
```

Then:

```bash
curl -fsS http://127.0.0.1:7153/stats.json | jq '.connections, .hashrate.pool_hs, .pool.pubkey'
curl -fsS http://127.0.0.1:7155/stats.json | jq '.connections, .pool.fee_bps'
```

Do not invite public miners until Knots is synced, DATUM and hosted Stratum are listening, the installer has the real pubkey, and one known client has submitted accepted shares.

---

## After launch

```bash
sudo bash /opt/arc-pool/health-check.sh
sudo /opt/arc-pool/venv/bin/python /opt/arc-pool/fee_policy.py
sudo journalctl -u arc-knots -u arc-ratum-prime -u arc-ratum-prime-hosted -u arc-gateway-standard -u arc-db-logger -u caddy -n 50 --no-pager
```
