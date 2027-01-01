---
title: ArcXBT Ecosystem — Unified Design System (DESIGN.md)
version: 3.0.0
status: canonical
audience: AI Coding Agents, Frontend Engineers, Desktop / Menu Bar App Engineers
scope: ArcXBT Web (arcxbt.com), Arc Hash Index, Pool Dashboard, Desktop & Menu Bar Apps
---

# ArcXBT Ecosystem — Unified Design System (`DESIGN.md` v3.0.0)

> **Agent Directive:** Treat this document as the single source of truth for all UI code, CSS/Tailwind tokens, typography, iconography, component layouts, and UX microcopy generated for **ArcXBT** and **Arc Mining Pool**. Prioritize **Fintech 3.0 restraint**, **radical transparency**, and **sovereign XBT node ownership** built on **Blake2b-256** Proof-of-Work. The primary pool path is **DATUM** decentralized block templates. Hosted Stratum is the labelled **Arc-built template** on-ramp and failover.

---

## 1. Design Philosophy: Square · Stripe · Cash App · Apple

### North Star Statement
> **"Your node is the new bank. Your block is the new ledger."**

ArcXBT is the infrastructure layer that empowers individual XBT node runners over centralized mining pools and economic gatekeepers. In the future, decentralized XBT mining forms the new-age banking layer—the more independent nodes, the more sovereign accounts powering the network.

### Core Tenets
1. **Your node, your block.** — Direct DATUM block-template construction over pool control.
2. **Sovereignty, no gatekeepers.** — Permissionless XBT participation without intermediaries.
3. **Verify, never trust.** — Deterministic, open-source Blake2b-256 proof over custodial promises.

### Brand Language & Taglines
- **Primary Tagline:** `Mine. Earn. Decentralize.`
- **Alternative Tagline:** `Powering the XBT Network.`
- **Mission Statement:** `Making XBT mining more accessible through connected, decentralized DATUM infrastructure.`
- **Protocol Focus:** Exclusively **XBT**, **Blake2b-256**, and **DATUM** decentralized block templates as the primary pool path. Hosted Stratum is the labelled on-ramp and failover (**Arc-built template**).

### Brand Pillars
| Pillar | Brand Meaning |
| :--- | :--- |
| **Connectivity** | Independent XBT nodes working together over DATUM |
| **Decentralization** | Distributed infrastructure, shared participation |
| **Trust** | Transparent, dependable Blake2b-256 mining |
| **Empowerment** | Access to XBT mining without unnecessary barriers |
| **Longevity** | Infrastructure built for the XBT network's future |

### Brand Vibe
`Innovative` · `Decentralized` · `Reliable` · `Forward-Thinking` · `XBT Native`

---

## 2. Hard Guardrails (MUST / MUST NOT)

Coding agents and copywriters **MUST** adhere to these constraints on every screen, component, and string:

| Category | MUST NOT (Banned Anti-Patterns) | MUST (Canonical Standard) |
| :--- | :--- | :--- |
| **Protocol & Network** | `BTC`, `Bitcoin`, `SHA-256`, presenting hosted Stratum as the primary template path | `XBT`, `Blake2b-256`, `DATUM` (`datum+tcp://`), Knots `29.4.3+`. Hosted Stratum only as labelled **Arc-built template** on-ramp/failover |
| **Cloud Infrastructure** | "Rent cloud hashpower", "Cloud Mining Contract", "Guaranteed daily return" | "Single-Tenant Dedicated Node", "Private Virtual Node", "Automated XBT Knots VPS" |
| **Color & Theme** | Neon green glows, oversaturated cyber palettes, muddy dark gradients | Cloud Light (`#F8F7F4`) daylight canvas, Charcoal (`#0C0D0F`) telemetry, Baton Orange (`#FF5700`) accent |
| **Visual Motifs** | 3D chrome coins, pickaxes, rocket ships, laser eyes, terminal scanlines | Geometric Arc mark, interconnected nodes, network pathways, subtle orange illumination |
| **Fee Presentation** | Hidden payout fees, opaque pool spreads, unstated hosting margins | Transparent dated fees: launch month DATUM `0%` / hosted Stratum `1.00%`; after launch month DATUM `1.00%` / hosted Stratum `1.50%` |
| **Financial Claims** | "Passive income", "Crypto APY", "Risk-free yield", "Get-rich returns" | "Sovereign Hashrate", "Direct Block Construction", "Protocol Block Subsidies" |
| **Data Disclosure** | Truncated logs, missing hash verifications, concealed payout contracts | Native BLAKE2b-256 download checksum pills, direct mempool links, verifiable open-source code |

### Approved vs. Banned Terminology
- **Use:** `XBT` | **Never:** `BTC`, `Bitcoin`, `Crypto`, `Digital Gold`, `Coins`
- **Use:** `Blake2b-256` | **Never:** `SHA-256`, `SHA256d`
- **Use:** `DATUM` (`datum+tcp://`) as the primary path. Hosted Stratum may appear only as **Arc-built template** on-ramp/failover (`stratum+tcp://stratum.arcxbt.com`).
- **Use:** `Dedicated Cloud Node` / `Single-Tenant Cloud Instance` | **Never:** `Cloud Mining`, `Mining Contract`
- **Use:** `DATUM Block Template Sovereignty` | **Never:** `Decentralized Yield`, `Mining APY`
- **Use:** `Coinbase Maturity Period` | **Never:** `Payout Lockup`, `Holding Period`
- **Use:** `Transaction Processing Fee` | **Never:** `Gas Fee`, `Network Cut`

---

## 3. Design Tokens (60-30-10 Architecture)

The palette follows a strict **60-30-10** rule: 60% neutral canvas, 30% structural surfaces/borders, and 10% purposeful accent/semantic markers.
- **Canonical Tokens:** Baton Orange (`#FF5700`), Charcoal (`#0C0D0F`), Cloud Light (`#F8F7F4`).

### CSS Custom Properties (`public/tokens.css`)
```css
:root {
  /* Primary Mode: Crisp Fintech Daylight (Default Web, Onboarding, Docs) */
  --bg-canvas: #F8F7F4;           /* 60% Primary background */
  --bg-surface: #F1EFEA;          /* 30% Nested containers, table headers, secondary pills */
  --bg-elevated: #FFFFFF;         /* Active cards, modals, dropdowns */
  --border-subtle: #E2DFD7;       /* 1px hairline borders, dividers, input strokes */
  --accent-primary: #FF5700;      /* 10% Baton Orange — CTAs, active steps, live pulse */
  --accent-hover: #E04D00;        /* Hover/pressed state for primary buttons */
  --text-primary: #0C0D0F;        /* Headings, primary metrics, high-emphasis body */
  --text-secondary: #6B7280;      /* Subtitles, labels, metadata, table columns */

  /* Semantic Status Tokens */
  --status-healthy: #168A56;      /* Synced node, active DATUM links */
  --status-maturing: #C27803;     /* Immature coinbase (< 25,920 blocks / 180 days) */
  --status-critical: #C93B2B;     /* Unreachable node, DATUM disconnect, RPC error */

  /* Spatial & Elevation */
  --radius-card: 12px;
  --radius-control: 8px;
  --radius-pill: 9999px;
  --shadow-subtle: 0 1px 3px rgba(0, 0, 0, 0.04);
  --container-max: 1160px;
}

/* Secondary Mode: Studio Carbon (Telemetry & Real-Time Monitoring) */
[data-theme="dark"], .theme-carbon {
  --bg-canvas: #0C0D0F;           /* Primary telemetry background */
  --bg-surface: #1B1E23;          /* Dark card background & grouping containers */
  --border-subtle: #2A2F37;       /* 1px framing border on dark cards */
  --accent-primary: #FF5700;      /* Baton Orange high-visibility highlights */
  --text-primary: #F5F4F0;        /* Display values, block heights, readouts */
  --text-secondary: #9BA1AA;      /* Unit markers, subtext, inactive tabs */
}
```

---

## 3. Desktop & Menu Bar App Guidelines (macOS / Electron / Tauri / SwiftUI)

When building a **menu bar or desktop companion app** (e.g. node/gateway monitor, hash index ticker, or launcher):

1. **Menu Bar Popover Geometry:**
   - Width: `360px–420px` fixed popover width; max height `560px–640px` with clean vertical scroll only if needed.
   - Outer padding: `16px` (`2 × 8px`). Section dividers: `1px solid #E2DFD7` (light) or `#2A2F37` (carbon).
   - **No nested cards inside the popover:** Stack sections vertically using hairline `divide-y` rows (like Apple Control Center / Cash App / Stripe Dashboard), not bordered boxes inside boxes.
2. **Menu Bar Icon & Status Indicator:**
   - Use the **180-degree Arc mark** as a monochrome template icon in the macOS menu bar, optionally paired with a compact `tabular-nums` readout (e.g., `LIVE` or synced block height).
   - Inside the popover header, show: `ArcXBT` wordmark + single status pill (`LIVE` in `#168A56` or `SYNCING` in `#C27803` or `OFFLINE` in `#C93B2B`).
3. **Dense Telemetry Row Pattern (Two-Line Symmetry):**
   - Keep metric strips flat and aligned:
     - Top line: `11px–12px` muted label (`Plus Jakarta Sans`)
     - Primary value: `16px–18px` bold `IBM Plex Mono` `tabular-nums` (neutral ink, never red/green)
     - Sub-label: `11px` muted `IBM Plex Mono` (USD conversion or context)
4. **Action Controls & Terminal Integration:**
   - Keep primary actions as clean pill or `8px`-radius buttons (`#FF5700` for the single primary CTA, hairline secondary buttons for `Copy Endpoint`, `Open /my-node`, `View Logs`).
   - Any copyable command or endpoint (`~/.arcxbt/bin/arc-node status`, `0.tcp.ngrok.io:XXXXX`) must use a single-click Copy button that swaps to `Copied` (`#168A56`) for `2000ms`.
5. **Security & Read-Only Separation:**
   - Desktop apps executing local CLI commands (`~/.arcxbt/bin/arc-node start all`, `switch-pool`, `verify --mode live`) must clearly distinguish **local control** from the **read-only `/my-node` web dashboard**. Never expose or log `.cookie` credentials, RPC passwords, or private keys.

---

## 4. Web & Documentation Patterns (`arcxbt.com` & `Arc Hash Index`)

- **Flat Benchmark Strip (4-Column):** `border-y` + `sm:divide-x` on `#F8F7F4`, neutral figures (`P50 Ask Clearing Rate`, `All-In Cost (85% Eff.)`, `Theoretical Network Yield`, `Target Efficiency`), with a quiet `11px` `#6E6B63` unit footnote below (`*Prices & yields denominated in BTC satoshis (sats/TH/d) and USD; mined block rewards settle in Bitcoin XBT (Blake2b).`).
- **Paper-Like `/docs` Standard (Square Developer Docs style):**
  - Clean `h2`/`h3`/`h4` headings, `15px` prose (`leading-[1.7]`), simple numbered/bulleted lists, flat `border-b` tables, and `#18181B` dark copyable terminal blocks (`rounded-xl`) with 1-click Copy buttons.
  - Reserve callouts for critical warnings only using a single flat `border-l-[3px] border-[#FF5700]` bar.

---

## 5. Protocol & Terminology Guardrails (Strict)

| Rule | MUST Use | MUST NOT Use |
| :--- | :--- | :--- |
| **Algorithm** | **Blake2b** | `Blake2b-256`, `SHA-256`, or any mention of `256` |
| **Chain / Asset** | **Bitcoin XBT**, **Bitcoin Knots (`29.4.3+`)** | `Crypto`, `Digital Gold`, `Coins`, `B-Chain` |
| **Gateway / Pool** | **DATUM**, **`ratum-gateway` (`0.1.74`)**, **TIDES** | Legacy custodial pool language |
| **Marketplaces** | **MiningRigRentals (MRR)**, **TideHash** | `NiceHash` |
| **Fees** | Launch month: DATUM **0%**, Stratum **1.00%**. After launch month: DATUM **1.00%**, Stratum **1.50%**. Solo **0%**. Live numbers live in the pool fee schedule. | Hidden fees or guaranteed returns |
| **Maturity** | **25,920-block (~180-day) Coinbase Maturity Period** | `Payout Lockup`, `Holding Period` |
| **Custody** | **Zero Key Custody** (direct `bc1q...` / `bc1p...` coinbase outputs) | Custodial balances, `APY`, `Passive Income` |

---

## 6. Agent Pre-Flight Checklist

- [ ] All backgrounds use Cloud Light (`#F8F7F4`) or Studio Carbon (`#0C0D0F`).
- [ ] Accent orange is strictly Baton Orange (`#FF5700`) / hover (`#E04D00`).
- [ ] UI text uses `Plus Jakarta Sans`; telemetry/hashes/URLs use `IBM Plex Mono` with `tabular-nums`.
- [ ] Strictly **XBT**, **Blake2b-256**, and **DATUM** as the primary path. Hosted Stratum appears only as labelled **Arc-built template** on-ramp/failover. Zero references to `SHA-256` or `BTC`/`Bitcoin`.
- [ ] Zero banned terms (`Cloud Mining`, `Crypto`, `APY`, `Passive Income`, `Gas Fee`, `Payout Lockup`).
