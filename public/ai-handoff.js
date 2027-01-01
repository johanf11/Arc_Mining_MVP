/**
 * State-aware "Guide Me with AI" prompt builder (shared by `/` and `/my-node`).
 * Builds a strictly redacted diagnostic snapshot (never includes private keys,
 * seed phrases, status tokens, cookies, or local filesystem paths).
 */

export function redactPayoutPrefix(address) {
  const clean = String(address || "").trim();
  if (!clean || clean === "bc1q...") return "not set";
  if (clean.length < 14) return clean.slice(0, 6) + "...";
  return `${clean.slice(0, 10)}...${clean.slice(-4)}`;
}

export function buildAiDiagnosticPrompt({
  page = "pool",
  code = "",
  mode = "Arc Pool",
  nodeState = "not paired",
  gatewayState = "not paired",
  tunnelHost = "datum.arcxbt.com:23335",
  payoutAddress = "",
  safeToRentSummary = "",
} = {}) {
  const safeCode = code || "unpaired";
  const safePayout = redactPayoutPrefix(payoutAddress);
  const safeHost = String(tunnelHost || "none").replace(/\/[^\s]*/g, "");

  const lines = [
    "You are helping me set up and verify ArcXBT Bitcoin (Blake2b) mining via DATUM.",
    "Strictly follow these rules:",
    "1. First confirm whether I want the zero-install Arc Pool path (launch month: DATUM 0% / hosted Stratum 1.00%; after 30 days from LAUNCH_DATE: DATUM 1.00% / Stratum 1.50%; datum.arcxbt.com:23335) or the Sovereign Solo/Self-Hosted laptop path (0% fee, Bitcoin Knots + ratum-gateway).",
    "2. Before I spend money on MiningRigRentals (Blake2b) or TideHash, verify all 3 Safe-to-Rent gates: (a) Node 100% synced (initialblockdownload === false, fresh tip), (b) Gateway actively serving templates, and (c) External Stratum/TCP handshake succeeds on a public host (never 127.0.0.1 or LAN IP).",
    "3. Guide me step-by-step and ask for only ONE redacted status line at a time. Never ask for private keys, seed phrases, RPC passwords, cookies, or status tokens.",
    "",
    "Redacted Diagnostic Snapshot:",
    `- Page: ${page}`,
    `- Pairing Code: ${safeCode}`,
    `- Selected Mode: ${mode}`,
    `- Node State: ${nodeState}`,
    `- Gateway State: ${gatewayState}`,
    `- Advertised Endpoint: ${safeHost}`,
    `- Payout Address Prefix: ${safePayout}`,
  ];
  if (safeToRentSummary) {
    lines.push(`- Safe-to-Rent Check: ${safeToRentSummary}`);
  }
  lines.push("", "What is my exact next step?");
  return lines.join("\n");
}

export function buildAssistantUrls(promptText) {
  const encoded = encodeURIComponent(promptText);
  return {
    chatgpt: `https://chatgpt.com/?q=${encoded}`,
    claude: `https://claude.ai/new?q=${encoded}`,
  };
}

let toastTimer = null;
export function showToast(message) {
  let el = document.getElementById("arc-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "arc-toast";
    el.className = "arc-toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("is-visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("is-visible");
  }, 2600);
}
