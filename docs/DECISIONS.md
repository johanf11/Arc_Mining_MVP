# Arc Pool decisions

Short log of owner decisions that the launch docs, env examples, and pool host must follow.

## 2027-01-01 — Weekend launch shape

1. **Positioning.** Arc Pool is a DATUM-first pool that should be easy for anyone to join. Hosted Stratum is the on-ramp and failover path. Hosted jobs are labelled **Arc-built template**.
2. **Fees.** Launch month is the first 30 days after configurable `LAUNCH_DATE`.
   - Launch month: DATUM **0%**, hosted Stratum **1.00%**.
   - After launch month: DATUM **1.00%** by default (`DATUM_FEE_BPS`, owner may change), hosted Stratum **1.50%**.
   - The switch is automatic from `/etc/arc-pool/fee-schedule.json`. `/api/stats` reports current and upcoming fees per path.
   - Charity stays optional and separate.
3. **Template presets.** The installer ships DATUM presets `arc-standard` (default), `core-default`, `knots-filtered`, `max-fees`, plus custom. Hosted Stratum starts with `arc-standard` and `knots-filtered`, each on its own port on `stratum.arcxbt.com`, subject to what one Knots node can serve. One Knots process has one mempool policy, so the weekend host starts `arc-standard` on `:23334` and reserves `knots-filtered` on `:23337` until a second node can serve a distinct policy.
4. **Failover.** DATUM miners add hosted Stratum on the `arc-standard` port (`stratum.arcxbt.com:23334`) as a backup pool. Failover shares are billed at the hosted Stratum rate.
5. **Host and DNS.** AWS Lightsail **$44** plan (8 GB RAM, 2 vCPU, 160 GB SSD, 5 TB transfer), Ubuntu LTS, static IP. Knots is pruned (`prune=20000`) with `txindex` off. DNS stays on Vercel: `datum`, `api.pool`, and `stratum` A records point at the Lightsail static IP. `pool.arcxbt.com` stays on Vercel.
6. **Deferred.** A Lazarus-style 15% hosted Stratum cap with spillover is a later idea. It is out of scope for this launch.

Market context used for the fee split: CONVOY runs about 1% DATUM and 2% Stratum failover. Lazarus moved DATUM from 0% to 0.5% and prices Stratum more punitively.
