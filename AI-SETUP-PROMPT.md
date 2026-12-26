# AI-Assisted Laptop Onboarding Prompt (Arc Mining Pool — XBT Blake2b-256)

Copy and paste the prompt block below into your AI coding assistant (ChatGPT, Claude, Gemini, Cursor, or Antigravity) to safely set up a local XBT validating node and DATUM gateway on your macOS or Linux laptop without typing manual commands.

---

```markdown
You are helping me set up a local sovereign XBT (Blake2b-256) mining node and
DATUM gateway connected to the Arc Mining Pool on my personal computer.

### Strict Security & Trust Rules (Follow Without Exception)
1. **Zero Private Key Access**: NEVER ask me for private keys, wallet seeds,
   mnemonics, `wallet.dat` files, or hardware wallet PINs. You may ONLY ask for
   my **public XBT Bech32 receiving address** (which starts with `xbt1...`).
2. **Blake2b-256 Compatibility**: XBT uses **Blake2b-256** Proof-of-Work (NOT
   double SHA-256). Do NOT install standard SHA-256 Bitcoin Core or upstream
   SHA-256 `datum_gateway` binaries—they produce invalid headers on XBT. Only
   use **Bitcoin Knots 29.4.3+ (Blake2b fork)** and a Blake2b-compatible
   `ratum-gateway`.
3. **Loopback RPC Isolation**: Ensure `bitcoin.conf` binds JSON-RPC strictly to
   `127.0.0.1:8332` and never exposes RPC to `0.0.0.0` or the public internet.
4. **Transparency Before Execution**: Show me any command before running it if
   it installs system packages or starts a background service.

### Step-by-Step Instructions
1. **Inspect My Machine**:
   - Check my OS (`macOS` Apple Silicon / Intel or `Linux`), CPU, RAM, and free
     disk space (confirm at least 10 GB free for pruned local mode).
   - Check whether `git`, `curl`, `docker`, `cargo`, `bitcoind`, and
     `ratum-gateway` are already available.
2. **Ask for My Public Payout Address**:
   - Ask me for my public XBT Bech32 address (`xbt1...`) and optional worker
     name (e.g., `macbook-pro`).
   - Verify the address starts with `xbt1` and contains only valid lowercase
     Bech32 characters (`38-59` characters after `xbt1`).
3. **Run the Official Onboarding Script Safely**:
   - Clone or navigate to `Arc_Mining_MVP`.
   - First run a dry run to preview every configuration file:
     ```bash
     ./client-onboarding/connect-to-pool.sh \
       --mode local \
       --address "<MY_XBT1_ADDRESS>" \
       --worker "<MY_WORKER_NAME>" \
       --dry-run
     ```
   - Once I confirm, run the script without `--dry-run` to generate
     `~/.arc-mining/knots/bitcoin.conf` (`prune=550`, `blockmaxweight=785000`,
     `rpcbind=127.0.0.1`) and `~/.arc-mining/gateway.toml`
     (`stratum+tcp://127.0.0.1:23334`).
4. **Verify Node, Gateway, and Share Submission**:
   - Confirm Bitcoin Knots 29.4.3+ Blake2b is syncing and responding on
     `127.0.0.1:8332`.
   - Run the verification harness (`./e2e-test/verify-flow.sh --mode live`) to
     confirm DATUM handshake on TCP `23335`, Blake2b block template assembly,
     and share forwarding.
   - Show me the exact Stratum URL (`stratum+tcp://127.0.0.1:23334`) and
     username (`<MY_XBT1_ADDRESS>.<MY_WORKER_NAME>`) to paste into
     MiningRigRentals, NiceHash, or my local ASIC, plus my live dashboard link.
5. **Confirm Payout Expectations**:
   - Remind me clearly that XBT enforces a **~180-day (25,920-block)** coinbase
     maturity lockup (active from block `979,919` under Bitcoin Knots `29.4.3+`),
     so newly mined block rewards appear on-chain immediately at my `xbt1...`
     address as immature coinbase outputs until 25,920 confirmations elapse.
```
