---
title: ArcXBT & Arc Mining Pool — Brand & Design System (DESIGN.md)
version: 2.0.0
status: canonical
audience: AI Coding Agents, Antigravity, Frontend Engineers, UI/UX Designers
scope: Marketing Web, Onboarding Wizards, Node Dashboard, Pool UI
---

# ArcXBT & Arc Mining Pool — Brand & Design System (`DESIGN.md`)

> **Agent Directive:** Treat this document as the single source of truth for all UI code, CSS/Tailwind tokens, typography, iconography, component layouts, and UX microcopy generated for **ArcXBT** and **Arc Mining Pool**. When in doubt, prioritize **Fintech 3.0 restraint**, **radical transparency**, and **sovereign node ownership** over generic crypto aesthetics.

---

## 1. Core Brand Ethos & Messaging

### North Star Statement
> **"Your node is the new bank. Your block is the new ledger."**

ArcXBT is the infrastructure layer that empowers individual node runners over centralized mining pools and economic gatekeepers. In the future, decentralized mining forms the new-age banking layer—the more independent nodes, the more sovereign accounts powering the network.

### Core Tenets
1. **Your node, your block.** — Direct block-template construction over pool control.
2. **Sovereignty, no gatekeepers.** — Permissionless participation without intermediaries.
3. **Verify, never trust.** — Deterministic, open-source proof over custodial promises.

### Brand Language & Taglines
- **Primary Tagline:** `Mine. Earn. Decentralize.`
- **Alternative Tagline:** `Powering the Bitcoin Network.`
- **Mission Statement:** `Making Bitcoin mining more accessible through connected, decentralized infrastructure.`
- **Supporting Lockups:** `"BITCOIN CLOUD MINING. POWERED BY DECENTRALIZATION."` | `"CLOUD MINING. POWERED BY BITCOIN."` | `"DECENTRALIZED BITCOIN MINING IN THE CLOUD."`

### Brand Pillars
| Pillar | Brand Meaning |
| :--- | :--- |
| **Connectivity** | Independent nodes working together |
| **Decentralization** | Distributed infrastructure, shared participation |
| **Trust** | Transparent, dependable mining |
| **Empowerment** | Access to Bitcoin mining without unnecessary barriers |
| **Longevity** | Infrastructure built for Bitcoin's future |

### Brand Vibe
`Innovative` · `Decentralized` · `Reliable` · `Forward-Thinking` · `Bitcoin Native`

---

## 2. Hard Guardrails (MUST / MUST NOT)

Coding agents and copywriters **MUST** adhere to these constraints on every screen, component, and string:

| Category | MUST NOT (Banned Anti-Patterns) | MUST (Canonical Standard) |
| :--- | :--- | :--- |
| **Cloud Infrastructure** | "Rent cloud hashpower", "Cloud Mining Contract", "Guaranteed daily return" | "Single-Tenant Dedicated Node", "Private Virtual Node", "Automated Knots VPS" |
| **Color & Theme** | Neon green glows, oversaturated cyber palettes, muddy dark gradients | Cloud Light (`#F8F7F4`) daylight canvas, Charcoal (`#0C0D0F`) telemetry, Baton Orange (`#FF5700`) accent |
| **Visual Motifs** | 3D chrome coins, pickaxes, rocket ships, laser eyes, terminal scanlines | Geometric Arc mark, interconnected nodes, network pathways, subtle orange illumination |
| **Fee Presentation** | Hidden payout fees, opaque pool spreads, unstated hosting margins | Transparent `0.5%–1.0%` DATUM pool fee compared directly to legacy `2.50%` pools |
| **Financial Claims** | "Passive income", "Crypto APY", "Risk-free yield", "Get-rich returns" | "Sovereign Hashrate", "Direct Block Construction", "Protocol Block Subsidies" |
| **Data Disclosure** | Truncated logs, missing hash verifications, concealed payout contracts | Native SHA-256 download pills, direct mempool links, verifiable open-source code |

### Approved vs. Banned Terminology
- **Use:** `XBT` / `Bitcoin` | **Never:** `Crypto`, `Digital Gold`, `Coins`
- **Use:** `Dedicated Cloud Node` | **Never:** `Cloud Mining`, `Mining Contract`
- **Use:** `Block Template Sovereignty` | **Never:** `Decentralized Yield`, `Mining APY`
- **Use:** `Coinbase Maturity Period` | **Never:** `Payout Lockup`, `Holding Period`
- **Use:** `Transaction Processing Fee` | **Never:** `Gas Fee`, `Network Cut`

---

## 3. Design Tokens (60-30-10 Architecture)

The palette follows a strict **60-30-10** rule: 60% neutral canvas, 30% structural surfaces/borders, and 10% purposeful accent/semantic markers.
- **Canonical Tokens:** Baton Orange (`#FF5700`), Charcoal (`#0C0D0F`), Cloud Light (`#F8F7F4`).
- *(Note: Slight tonal variants `#0B0B0C` / `#111111` and `#F7F7F7` / `#F8F8F8` appear on print/brand boards, but digital code must use the canonical hexes below.)*

### CSS Custom Properties (`tokens.css`)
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
  --status-healthy: #168A56;      /* Synced node, active Stratum links */
  --status-maturing: #C27803;     /* Immature coinbase (< 25,920 blocks / 180 days) */
  --status-critical: #C93B2B;     /* Unreachable node, Stratum disconnect, RPC error */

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

### Tailwind CSS Configuration (`tailwind.config.js` snippet)
```js
module.exports = {
  theme: {
    extend: {
      colors: {
        baton: {
          DEFAULT: '#FF5700',
          hover: '#E04D00',
        },
        charcoal: {
          DEFAULT: '#0C0D0F',
          surface: '#1B1E23',
          border: '#2A2F37',
        },
        cloud: {
          DEFAULT: '#F8F7F4',
          surface: '#F1EFEA',
          border: '#E2DFD7',
        },
        muted: '#6B7280',
        status: {
          healthy: '#168A56',
          maturing: '#C27803',
          critical: '#C93B2B',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      borderRadius: {
        card: '12px',
        control: '8px',
      },
      maxWidth: {
        container: '1160px',
      },
      boxShadow: {
        subtle: '0 1px 3px rgba(0, 0, 0, 0.04)',
      },
    },
  },
};
```

---

## 4. Typography & Spatial Rhythm

### Font Families
- **Display, Headlines & UI:** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`). Negative tracking on headings (`-0.025em` default).
- **Monospace (Telemetry, Stratum URLs, Hashes, Block Heights):** `IBM Plex Mono` (`400`, `600`). Always enable `font-variant-numeric: tabular-nums;` for aligned data grids.

### Type Scale
| Style Level | Font Family | Size | Weight | Line Height | Letter Spacing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero H1** | Plus Jakarta Sans | `32px` | Bold (`700`) | `1.15` | `-0.03em` |
| **Section H2** | Plus Jakarta Sans | `22px` | Bold (`700`) | `1.25` | `-0.02em` |
| **Card H3** | Plus Jakarta Sans | `16px` | SemiBold (`600`) | `1.30` | `-0.01em` |
| **Body Lead** | Plus Jakarta Sans | `14px` | Regular (`400`) | `1.50` | `0.00em` |
| **Body Default** | Plus Jakarta Sans | `12px` | Regular (`400`) | `1.50` | `0.00em` |
| **Caption / Meta** | Plus Jakarta Sans | `10px` | Medium (`500`) | `1.35` | `+0.01em` |
| **Monospace Telemetry** | IBM Plex Mono | `11px` | Regular (`400`) / SemiBold (`600`) | `1.40` | `-0.01em` |

### Layout & Spacing Rules
- **8px Spatial Grid:** All paddings, margins, and gaps must be multiples of `8px` (`8px`, `16px`, `24px`, `32px`, `48px`, `64px`).
- **Card Styling:** `1px solid var(--border-subtle)` + `box-shadow: 0 1px 3px rgba(0,0,0,0.04)`. Heavy blurred drop shadows are prohibited.
- **Corner Radii:** Cards/Modals = `12px` | Buttons/Inputs/Badges = `8px` | Status dots = `9999px`.
- **Container:** `max-width: 1160px`, horizontal gutter `24px` (mobile) / `48px` (desktop).

---

## 5. Brand Mark & Graphic Language

- **The Arc Mark:** A clean 180-degree half-arch stroke terminating in a luminous **Baton Orange (`#FF5700`)** node dot on the right terminus.
- **Wordmark Lockup:** Horizontal primary lockup with a thin vertical divider rule between the Arc mark and `ArcXBT`.
  - Light surface: Arc & `Arc` in `#0C0D0F`, `XBT` in `#FF5700`.
  - Dark surface: Arc & `Arc` in `#FFFFFF`, `XBT` in `#FF5700`.
- **Approved Variations:** Stacked lockup, circular emblem, tagline lockups, orange reverse lockup, favicons (`64px`, `32px`, `16px`).
- **Graphic Language:** Interconnected nodes, network pathways, distributed infrastructure, concentric signal arcs, and subtle orange illumination over dark global backdrops.
- **Clear Space:** Minimum padding on all four sides equal to the stroke width of the arch.
- **Forbidden:** Heavy outer glows, metallic bevels, pickaxe icons, 3D coins, or tilted perspective transforms.

---

## 6. Canonical UI Components & Specifications

### A. Dual-Pathway Selector Card (Onboarding)
- **Pathway A (`Sovereign Local Node`):** Neutral card (`#FFFFFF` with `1px solid #E2DFD7`), `$0 / month (100% Free Script)`, automated Knots & DATUM setup, CTA: `Download Shell Installer`.
- **Pathway B (`Single-Tenant Cloud Instance`):** Highlighted card (`1px solid #FF5700`), `$15 / month` with badge `6-12 MO INTRO FREE`, 1-click DigitalOcean / Hetzner / Vultr deploy, footnote: *"Single-Tenant Dedicated Instance — Never shared cloud mining."*, CTA: `Deploy Private Dedicated Node`.

### B. Zero-Terminal Onboarding Stepper
- **3 Stages:** `Step 1: Knots Node Sync` → `Step 2: DATUM Gateway` → `Step 3: Miner Connected`.
- **States:** Default (`#E2DFD7`), In-Progress (`#FF5700` pulsing dot + `%`), Completed (`#168A56` checkmark).
- **Progressive Disclosure:** Secondary button `"View Real-Time Technical Logs"` toggles a drawer using `IBM Plex Mono` on `#0C0D0F` surface with a `"Copy Verification Output"` action.

### C. 180-Day Coinbase Maturity Progress Component
- Displays confirmed blocks out of `25,920` total blocks (`~180 days`), percentage unlocked, and estimated unlock date/block height.
- **Track:** `6px` rounded bar using `--status-maturing` (`#C27803`) fill on `--bg-surface` (`#F1EFEA`) track.
- **Tooltip Copy:** Explains that pooled DATUM templates use a 25,920-block window to prevent reorg balance invalidation, and rewards are secured non-custodially.

### D. Copyable Stratum & XBT Endpoint Pill
- Renders `stratum+tcp://pool.arcxbt.com:3333` in `IBM Plex Mono` `11px` bold.
- `[ COPY ]` button swaps to `[ COPIED ]` in `#168A56` for `2000ms`.
- `[ SHOW QR CODE ]` button opens an unblurred QR matrix formatted for AxeOS / Bitaxe camera scanning.

### E. Open-Source Verification Footer / Badge
- Displays active release tag (e.g., `v1.2.0-knots-datum`), full 64-character `SHA-256` checksum in `IBM Plex Mono`, `[ Copy Hash ]`, GitHub source link, and GPG signing key.

---

## 7. UX Microcopy Rules

| Context | Recommended Copy | Prohibited Copy |
| :--- | :--- | :--- |
| **Node Deployment** | `"Deploying your single-tenant dedicated Knots instance..."` | `"Spinning up your crypto cloud rig..."` |
| **Pool Fees** | `"0.5% flat pool fee. Compare to legacy pools charging 2.50%."` | `"Cheapest pool guaranteed to make you rich."` |
| **Coinbase Maturity** | `"Immature block reward. Protocol unlocks in 18,240 blocks (~124 days)."` | `"Earnings locked by pool admin."` |
| **Connection Error** | `"Stratum connection interrupted. Local retry 3 of 5 in progress."` | `"Mining failure! Hashrate lost!"` |
| **DATUM Template** | `"Your node constructed this block template. You control transaction inclusion."` | `"You are getting decentralized rewards."` |

---

## 8. Agent Pre-Flight Verification Checklist

Before finalizing any generated UI or copy for ArcXBT, verify:
- [ ] All backgrounds use Cloud Light (`#F8F7F4`) or Studio Carbon (`#0C0D0F`)—no unapproved dark blues or neon blacks.
- [ ] Accent orange is strictly Baton Orange (`#FF5700`) / hover (`#E04D00`).
- [ ] UI text uses `Plus Jakarta Sans`; telemetry/hashes/URLs use `IBM Plex Mono` with `tabular-nums`.
- [ ] Spacing adheres to `8px` increments; cards use `12px` radius with `1px` hairline borders.
- [ ] Zero banned terms appear (`Cloud Mining`, `Crypto`, `APY`, `Passive Income`, `Gas Fee`).
- [ ] Dual-audience clarity: simple top layer with one-click access to raw hashes, logs, and RPC/Stratum endpoints.