# Arc Mining Pool — Node & Miner Metrics Demo Walkthrough

This document provides visual reference screenshots of the `/my-node` **Mining activity** experience when a node is actively hashing and after the pool wins a block (including the `25,920`-block Coinbase Maturity Period).

---

## 1. Full `/my-node` Dashboard (Light & Dark Modes)

- **Light Mode (Fintech Daylight):** [demo-my-node-overview-light.png](assets/demo/demo-my-node-overview-light.png)
- **Dark Mode (Studio Carbon):** [demo-my-node-overview-dark.png](assets/demo/demo-my-node-overview-dark.png)

---

## 2. Mining Activity — Overview

Shows real-time hashrate, accepted shares, estimated daily XBT, TIDES payout window warm-up, cumulative earnings, interactive `1H | 6H | 24H | 14D` hashrate chart, and the subtle 1-line block-won notice when the pool finds a block.

![Mining Activity Overview (Light)](assets/demo/demo-mining-activity-overview-light.png)

![Mining Activity Overview (Dark)](assets/demo/demo-mining-activity-overview-dark.png)

---

## 3. Mining Activity — Workers

Breaks down multi-source hashrate across rented rigs (e.g., MiningRigRentals, TideHash) and direct hardware connected to your node.

![Mining Activity Workers (Light)](assets/demo/demo-mining-activity-workers-light.png)

---

## 4. Mining Activity — Payouts & Coinbase Maturity

Tracks **Total Earned**, **Maturing** (`< 25,920` confirmations, ~180 days nominal), and **Next Block** projected share, plus a per-block maturity table and **Export CSV** (`utc_timestamp,block_height,payout_address_or_txid,xbt_amount,xbt_usd_spot,estimated_maturity_utc,mode`).

![Mining Activity Payouts (Light)](assets/demo/demo-mining-activity-payouts-light.png)

![Mining Activity Payouts (Dark)](assets/demo/demo-mining-activity-payouts-dark.png)
