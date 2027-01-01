---
title: ArcXBT & Arc Mining Pool — Brand & Design System (DESIGN.md)
version: 2.1.0
status: canonical
audience: AI Coding Agents, Antigravity, Frontend Engineers, UI/UX Designers
scope: Marketing Web, Onboarding Wizards, Node Dashboard, Pool UI
---

# ArcXBT & Arc Mining Pool — Brand & Design System (`DESIGN.md`)

> **Agent Directive:** Treat this document as the single source of truth for all UI code, CSS/Tailwind tokens, typography, iconography, component layouts, and UX microcopy generated for **ArcXBT** and **Arc Mining Pool**. Prioritize **Fintech 3.0 restraint**, **radical transparency**, and **sovereign XBT node ownership** built on **Blake2b-256** Proof-of-Work. The primary pool path is **DATUM** decentralized block templates. Hosted Stratum is the labelled **Arc-built template** on-ramp and failover.

---

## 1. Core Brand Ethos & Messaging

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

## 4. Typography & Spatial Rhythm

- **Display, Headlines & UI:** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`). Negative tracking on headings (`-0.025em` default).
- **Monospace (Telemetry, DATUM URLs, Blake2b-256 Hashes, Block Heights):** `IBM Plex Mono` (`400`, `600`) with `font-variant-numeric: tabular-nums;`.
- **8px Spatial Grid:** All paddings, margins, and gaps must be multiples of `8px` (`8px`, `16px`, `24px`, `32px`, `48px`, `64px`).
- **Card Styling:** `1px solid var(--border-subtle)` + `box-shadow: 0 1px 3px rgba(0,0,0,0.04)`.
- **Corner Radii:** Cards/Modals = `12px` | Buttons/Inputs/Badges = `8px` | Status dots = `9999px`.
- **Container:** `max-width: 1160px`, horizontal gutter `24px` (mobile) / `48px` (desktop).

---

## 5. Brand Mark & Graphic Language

- **The Arc Mark:** A clean 180-degree half-arch stroke terminating in a luminous **Baton Orange (`#FF5700`)** node dot on the right terminus.
- **Wordmark Lockup:** Horizontal primary lockup with a thin vertical divider rule between the Arc mark and `ArcXBT` (`Arc` in `#0C0D0F` on light / `#FFFFFF` on dark, `XBT` in `#FF5700`).

---

## 6. Canonical UI Components & Specifications

- **A. Dual-Pathway Selector Card:** `Sovereign Local Node` (`$0 / month`) vs. `Single-Tenant Cloud Instance` (`$15 / month`, `6–12 MO INTRO FREE`, *"Single-Tenant Dedicated Instance — Never shared cloud mining."*).
- **B. Zero-Terminal Onboarding Stepper:** `Step 1: XBT Knots Node Sync` → `Step 2: DATUM Gateway` → `Step 3: Miner Connected` + Studio Carbon `"View Real-Time Technical Logs"` drawer.
- **C. 180-Day Coinbase Maturity Progress Component:** `6px` `#C27803` progress bar tracking confirmed blocks out of `25,920`.
- **D. Copyable DATUM & XBT Endpoint Pill:** Renders `datum+tcp://...` in `IBM Plex Mono` `11px` bold, `[ COPY ]` → `[ COPIED ]` (`#168A56`, `2000ms`), and crisp `[ SHOW QR CODE ]` modal.
- **E. Open-Source Verification Footer / Badge:** Displays release tag, full 64-character **BLAKE2b-256** checksum in `IBM Plex Mono`, `[ Copy Hash ]`, and GitHub source link.

---

## 7. Agent Pre-Flight Verification Checklist

- [ ] All backgrounds use Cloud Light (`#F8F7F4`) or Studio Carbon (`#0C0D0F`).
- [ ] Accent orange is strictly Baton Orange (`#FF5700`) / hover (`#E04D00`).
- [ ] UI text uses `Plus Jakarta Sans`; telemetry/hashes/URLs use `IBM Plex Mono` with `tabular-nums`.
- [ ] Strictly **XBT**, **Blake2b-256**, and **DATUM** as the primary path. Hosted Stratum appears only as labelled **Arc-built template** on-ramp/failover. Zero references to `SHA-256` or `BTC`/`Bitcoin`.
- [ ] Zero banned terms (`Cloud Mining`, `Crypto`, `APY`, `Passive Income`, `Gas Fee`, `Payout Lockup`).