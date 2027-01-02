// ============================================================================
// ArcXBT — Lightweight EN / ES / FR Internationalization & Settings Dropdown
// Persists selection in localStorage ("arcxbt_lang") across / and /my-node.
// Technical identifiers (bc1q..., ARC-XXXX, TH/s, sats/TH/day, XBT, etc.) stay untouched.
// ============================================================================

const STORAGE_KEY = "arcxbt_lang";
const SUPPORTED = ["en", "es", "fr"];

export const TRANSLATIONS = {
  en: {
    // Header & common buttons
    nav_my_node: "My Node",
    nav_pool: "Pool",
    nav_guide: "Guide",
    read_tech_guide: "Read Technical Guide →",
    tip_local_host: "Local addresses (<code>127.0.0.1</code> / LAN) only work for local or same-network miners. Remote rentals (TideHash or MRR) need a public IP, port forward, tunnel, or VPS.",
    tip_mode_switch: "Arc Pool smooths variance. Solo mode keeps the full block reward with high variance. Switching tabs does not edit a remote node's config file.",
    tip_reward_unlock: "Per XBT consensus, mined coinbase rewards unlock after 25,920 blocks (~180 days).",
    theme_dark: "Dark",
    theme_light: "Light",
    btn_refresh: "Refresh",
    btn_lookup: "Look Up",
    btn_view_node: "View Node",
    btn_copy: "Copy",
    btn_copied: "Copied",
    btn_failed: "Failed",
    btn_qr_code: "QR Code",
    btn_done: "Done",
    btn_show_all: "Show all",
    btn_copy_setup: "Copy Setup Command",
    settings_aria: "Language settings",
    lang_heading: "Language",

    // Footer
    footer_tagline: "ArcXBT · Non-custodial · Zero private keys stored",
    footer_open_source: "Open source",

    // Pool page (/)
    launch_banner: "ARC MINING POOL · DATUM {datum} · STRATUM {stratum}",
    pool_title: "Arc Mining Pool",
    pool_subtitle: "Non-custodial Bitcoin (Blake2b) mining. Launch month: DATUM 0%, hosted Stratum 1.00%. After that: DATUM 1.00%, hosted Stratum 1.50%.",
    pool_lookup_placeholder: "Enter pairing code (ARC-XXXX) or bc1q... address",
    pool_lookup_error: "Enter a pairing code like ARC-7K2M or a valid Bitcoin/XBT address (bc1q..., bc1p..., 1..., 3...).",
    pool_status_connecting: "Connecting",
    pool_status_live: "Live Pool",
    pool_status_preview: "Preview Data",
    pool_status_offline: "Offline",
    kpi_hashrate: "Pool Hashrate",
    kpi_miners: "Active Miners",
    kpi_blocks: "Blocks Mined",
    workers_heading: "Active miners",
    workers_sub: "Live 10-minute hashrate and accepted shares",
    workers_filtered: "Filtered to {addr}",
    workers_empty: "No active miners in the last 10 minutes.",
    th_worker: "Worker",
    th_address: "Address",
    th_hashrate: "Hashrate",
    th_shares: "Shares",
    th_window_share: "Window share",
    th_last_seen: "Last seen",
    blocks_heading: "Recent blocks",
    blocks_sub: "Rewards go straight to your wallet and unlock after ~180 days (25,920 blocks).",
    blocks_empty: "No blocks mined yet.",
    th_block: "Block",
    th_reward: "Reward",
    th_maturity: "Maturity",
    th_status: "Status",
    status_spendable: "Spendable",
    status_days_left: "~{days}d left",
    connect_heading: "Connect your Mac or Linux laptop",
    connect_sub: "Run your own Bitcoin Knots node + DATUM gateway to build your own block templates, keep payouts non-custodial, and pay lower fees.",
    connect_addr_placeholder: "bc1q... payout address",
    connect_worker_placeholder: "Worker (optional)",
    mode_arc_pool: "Arc Pool",
    mode_solo: "Solo / Self-Hosted",
    mode_custom_pool: "Other Pool",
    mode_desc_pool: "Direct DATUM fees stay below hosted Stratum: 0% vs 1.00% during launch month, then 1.00% vs 1.50%.",
    mode_desc_solo: "Non-pooled DATUM solo mode · 0% pool fee · full block reward on a win (high variance).<br>Builds templates directly on your local node.",
    mode_desc_custom: "Connect to any third-party DATUM pool · zero lock-in.<br>Enter the pool's host, port, and 128-hex DATUM pubkey below.",
    solo_local_gateway_tip: "Local gateway listens on <code>127.0.0.1:23334</code> for local miners — expose a public/forwarded port before renting remote hashrate.",
    addr_valid: "Valid {label} address.",
    rentals_summary: "Renting hashrate? TideHash first, MRR fallback",
    rental_tidehash_title: "TideHash — Recommended rental for DATUM",
    rental_tidehash_body: "TideHash is a bid marketplace for Blake2b (XBT) hashrate: rent at <a class='rental-link' href='https://tidehash.com/' target='_blank' rel='noopener noreferrer'>tidehash.com ↗</a> and point it at your own DATUM gateway. Your node still builds the block templates; no account or prepaid balance is needed.",
    rental_mrr_title: "MiningRigRentals (MRR) — Hosted Stratum fallback",
    mrr_prompt: "Hosted on-ramp and failover with Arc-built template jobs. Failover shares are billed at the hosted Stratum rate.",
    rental_fee_compare: "Default fees: DATUM 0% during launch month, then 1.00%. Hosted Stratum 1.00%, then 1.50%.",
    preview_details: "Preview command & endpoint details",
    detail_pool_endpoint: "Pool Endpoint",
    detail_pool_fee: "Pool Fee",
    fee_base: "{pct}% base",
    loading: "Loading...",

    // /my-node page
    my_welcome_title: "Check your node",
    my_welcome_sub: "Enter the pairing code from your setup script to see your live connection and mining details.",
    my_code_invalid: "Please enter a valid code like ARC-7K2M.",
    my_code_not_found: 'Code {code} wasn\'t found. Run "arc-node link" on your device to get a fresh link.',
    my_rate_limited: "Checking paused briefly — will resume automatically.",
    my_load_error: "Unable to load node status right now.",
    my_conn_interrupted: "Connection interrupted — retrying automatically.",
    my_stale_note: 'Last update {age}. Run "arc-node link" on your device to refresh.',
    my_meta_device: "Device",
    my_meta_payout: "Payout",
    my_meta_updated: "Updated",
    my_default_device: "My Laptop",

    // Overall hero states
    hero_pill_attention: "Action needed",
    hero_title_attention: "Your node needs attention",
    hero_sub_attention: "One of your local services is paused. See the step below to restart it.",
    hero_pill_syncing: "Syncing · {pct}%",
    hero_title_connected: "Your node is connected",
    hero_sub_syncing: "Finishing initial sync quietly in the background. You're all set.",
    hero_pill_active: "Mining active",
    hero_title_mining: "You're mining Bitcoin",
    hero_sub_mining: "Your node is synced, connected, and submitting live shares.",
    hero_sub_mining_solo: "Your node is synced, connected, and hashing live.",
    hero_pill_ready: "Ready to mine",
    hero_title_ready: "Your node is ready",
    hero_sub_ready: "Point your hashrate using the details below to start earning.",

    // Checklist
    checklist_heading: "Connection status",
    checklist_count: "{ready} of 4 ready",
    step1_title: "Bitcoin Node",
    step1_paused_badge: "Paused",
    step1_paused_desc: "Your Bitcoin node is paused.",
    step1_synced_badge: "Synced",
    step1_synced_desc: "Up to date at block #{height}.",
    step1_syncing_desc: "Syncing quietly in the background.",
    step2_title: "Mining Gateway",
    step2_offline_badge: "Offline",
    step2_offline_desc: "Your mining gateway is not running.",
    step2_connected_badge: "Connected",
    step2_connected_solo: "Connected directly to your node (Solo mode, 0% fee).",
    step2_connected_pool: "Connected to Arc Mining Pool. Current DATUM and hosted Stratum fees appear in the live fee banner.",
    step2_connecting_badge: "Connecting",
    step2_connecting_desc: "Connecting to Arc Mining Pool...",
    step3_title: "Hashrate Connection",
    step3_ready_badge: "Ready",
    step3_ready_desc: "Ready to accept hashrate. Copy your details below.",
    step3_starting_badge: "Starting",
    step3_starting_desc: "Warming up your mining port...",
    step3_not_ready_badge: "Not ready",
    step3_not_ready_desc: "Start your node and gateway first.",
    step4_title: "Live Mining",
    step4_active_badge: "Active",
    step4_active_desc: "{ths} TH/s · {shares} valid share(s) in the last 10 minutes.",
    step4_waiting_badge: "Waiting",
    step4_waiting_desc: "Waiting for your first share.",
    run_to_restart: "Run to restart:",

    // Point your hashrate
    point_heading: "Point your hashrate",
    point_sub: "Paste these into MiningRigRentals (Blake2b), TideHash, or your miner.",
    kv_pool_host: "Pool Host:Port",
    kv_port: "Port",
    kv_worker: "Worker",
    kv_password: "Password",
    host_local: "This device (local)",
    host_badge_local: "Local only",
    host_badge_mrr: "Ready for MRR",
    host_local_guardrail: "Remote marketplaces like MiningRigRentals (MRR) can't reach a local computer directly. Switch to a public/forwarded endpoint, a cloud node, or the Arc hosted pool address before renting hash.",
    host_local_tooltip: "Remote hash marketplaces require a publicly reachable host and port.",
    host_local_copy_warn: "Local address only — do not paste into remote MRR rentals.",
    rental_tip_live: '<strong>Rental tip:</strong> Keep Blake2b bids at or below the live P50 median of <strong>{p50} sats/TH/day</strong> for healthy margins. <a href="https://arc-hash-index.vercel.app/" target="_blank" rel="noopener noreferrer">Arc Hash Index →</a>',
    rental_tip_fallback: '<strong>Rental tip:</strong> Check live Blake2b P50 rental pricing on the <a href="https://arc-hash-index.vercel.app/" target="_blank" rel="noopener noreferrer">Arc Hash Index →</a> before bidding.',

    // Mining activity
    activity_heading: "Mining activity",
    activity_view_pool: "View pool →",
    stat_hashrate: "Hashrate",
    stat_valid_shares: "Valid Shares",
    stat_reward_unlock: "Reward Unlock",
    stat_days_180: "~180 days",
    tech_details: "Technical details",
    detail_block_height: "Block Height",
    detail_node_version: "Node Version",
    detail_gateway: "Gateway",
    detail_mode_fee: "Mode / Fee",
    mode_solo_fee: "Solo · 0% fee",
    mode_pool_fee: "Arc Pool · DATUM launch fee",

    // QR Modal
    qr_title: "Mining Endpoint QR",
    qr_sub: "Scan with your Blake2b miner",

    // Relative time
    time_just_now: "Just now",
    time_sec_ago: "{n}s ago",
    time_min_ago: "{n}m ago",
    time_hr_ago: "{n}h ago",

    // Offline / stale node state
    status_offline: "Offline",
    hero_title_offline: "Your node is offline",
    hero_sub_offline: 'Last heartbeat: {age}. Start your node or run "arc-node watch" on your device to reconnect.',
    step1_offline_desc: "Last seen {age} at block #{height}.",
    step2_offline_heartbeat: "Gateway heartbeat paused ({age}).",
    step3_offline_desc: "Start your node or tunnel before pointing hashrate.",
    step4_offline_desc: "Node offline · Last update {age}.",

    // External / third-party pool confirmation
    ext_pool_connected: "Connected to {name}",
    ext_pool_configured: "Configured for {name}",
    ext_pool_desc_node: "Building templates on your node. Payouts and share history live on the pool's site.",
    ext_pool_desc_dash: "{worker} · Payouts and share history are tracked on the pool's site.",
    ext_pool_solo_connected: "Solo / Self-Hosted · Connected",
    ext_pool_solo_label: "Solo / Self-Hosted",
    ext_pool_solo_host: "Local Node (0% fee)",
    ext_pool_solo_desc: "{worker} · Mining solo on your node (not pooled on Arc Pool).",
    ext_pool_visit: "Visit Pool ↗",
    ext_pool_fee_label: "External pool",
    step2_connected_ext: "Connected to {endpoint} — building block templates on your node.",
    tip_ext_pool_node: "Your node builds its own block templates via DATUM and submits shares to this third-party pool. Open the pool's site to view pool payouts and share history.",
    tip_ext_pool_dash: "Your paired node is hashing outside Arc Pool. ArcXBT never gatekeeps your pool choice — visit the pool's site for pool payouts and share history.",

    // Other Pool & mode-mismatch switch panel (/my-node)
    mode_desc_custom_node: "Zero lock-in DATUM mode · Point hash at your node below, which forwards shares to your chosen pool.<br>Switch pools anytime with one command.",
    switch_strip_label: "Your node is currently on {current}. Run to switch to {target}:",
    mode_label_solo: "Solo mode",
    mode_label_arc: "Arc Pool",
    btn_copy_switch: "Copy Switch Command",
    custom_host_placeholder: "Pool host (e.g. datum.lazarus-xbt.xyz)",
    custom_port_placeholder: "Port",
    custom_pubkey_placeholder: "Pool DATUM public key (128 hex characters)",
    custom_url_placeholder: "Pool website URL (optional, e.g. https://pool.lazarus-xbt.xyz)",
    custom_hint_default: "Enter any DATUM pool's host, port, and 128-hex pubkey to copy a 1-line switch command.",
    custom_err_host: "Enter the external DATUM pool hostname.",
    custom_err_pubkey: "DATUM pubkey must be 128 hex characters ({len}/128).",
    custom_ok_ready: "Ready: {endpoint} · Run the copied command on your node to switch pools.",
    custom_hint_pubkey: "Paste the pool's 128-hex DATUM public key to complete the switch command.",

    // Safe-to-Rent Pre-Flight Gates
    safe_checking: "Checking external Stratum handshake...",
    safe_verified: "✓ Verified Live — Safe to rent hash{lat}",
    safe_blocked: "Not ready for MRR spend yet",
    btn_test_conn: "Test Connection",
    btn_testing: "Testing...",
    gate_sync_solo: "Sync complete",
    gate_sync_pool: "Hosted pool synced",
    gate_tpl_solo: "Serving templates",
    gate_tpl_pool: "DATUM templates",
    gate_stratum: "External Stratum handshake",
    badge_unverified: "Unverified",
    badge_verifying: "Verifying...",

    // Light 4 stages & waiting with session shares
    stage_connected: "Connected",
    stage_job_ready: "Job Ready",
    stage_hashing_live: "Hashing Live",
    stage_shares_flowing: "Shares Flowing",
    stage_stale: "Stale / Reconnecting",
    step4_waiting_session: "Waiting for hash · {shares} session shares accepted.",
    step4_handshake_badge: "Handshake",
    step4_handshake_desc: "Miner handshake received. Waiting for first job dispatch.",
    step4_templates_desc: "Connected · Receiving live block templates.",

    // Guide Me with AI strip
    ai_strip_title: "Need a hand? Guide me with AI",
    ai_strip_sub_pool: "Pre-fills a redacted setup prompt (zero keys or tokens) for step-by-step help.",
    ai_strip_sub_node: "Pre-fills a redacted snapshot (zero keys or tokens) for step-by-step help.",
    btn_ask_ai: "Ask Your AI",

    // Rolling 24h / 14d activity
    stat_valid_shares_24h: "Valid Shares (24h)",
    stat_valid_shares_14d: "Valid Shares (14d)",
    stat_peak_ths: "Peak {ths} TH/s",
    stat_this_session: "{n} this session",
    tip_rolling_shares: "Rolling shares submitted by your node across sessions and restarts (14-day TIDES window). Exact pool payout-window weighting is tracked on the pool's site.",
  },

  es: {
    nav_my_node: "Mi Nodo",
    nav_pool: "Pool",
    nav_guide: "Guía",
    read_tech_guide: "Leer Guía Técnica →",
    tip_local_host: "Las direcciones locales (<code>127.0.0.1</code> / LAN) solo funcionan para mineros locales o de la misma red. Los alquileres remotos (TideHash o MRR) requieren IP pública, puerto abierto, túnel o VPS.",
    tip_mode_switch: "Arc Pool suaviza la varianza. El modo Solo conserva la recompensa completa del bloque con alta varianza. Cambiar pestañas no edita la configuración de un nodo remoto.",
    tip_reward_unlock: "Según el consenso de XBT, las recompensas coinbase minadas se desbloquean tras 25,920 bloques (~180 días).",
    theme_dark: "Oscuro",
    theme_light: "Claro",
    btn_refresh: "Actualizar",
    btn_lookup: "Buscar",
    btn_view_node: "Ver Nodo",
    btn_copy: "Copiar",
    btn_copied: "Copiado",
    btn_failed: "Error",
    btn_qr_code: "Código QR",
    btn_done: "Listo",
    btn_show_all: "Ver todos",
    btn_copy_setup: "Copiar comando",
    settings_aria: "Idioma",
    lang_heading: "Idioma",

    footer_tagline: "ArcXBT · Sin custodia · Sin claves privadas",
    footer_open_source: "Código abierto",

    launch_banner: "ARC MINING POOL · DATUM {datum} · STRATUM {stratum}",
    pool_title: "Arc Mining Pool",
    pool_subtitle: "Minería de Bitcoin (Blake2b) sencilla y sin custodia. Las recompensas van directo a tu wallet.",
    pool_lookup_placeholder: "Ingresa código (ARC-XXXX) o dirección bc1q...",
    pool_lookup_error: "Ingresa un código como ARC-7K2M o una dirección Bitcoin/XBT válida (bc1q..., bc1p..., 1..., 3...).",
    pool_status_connecting: "Conectando",
    pool_status_live: "Pool en vivo",
    pool_status_preview: "Vista previa",
    pool_status_offline: "Sin conexión",
    kpi_hashrate: "Hashrate del Pool",
    kpi_miners: "Mineros activos",
    kpi_blocks: "Bloques minados",
    workers_heading: "Mineros activos",
    workers_sub: "Hashrate en vivo (10 min) y shares aceptados",
    workers_filtered: "Filtrado por {addr}",
    workers_empty: "No hay mineros activos en los últimos 10 minutos.",
    th_worker: "Worker",
    th_address: "Dirección",
    th_hashrate: "Hashrate",
    th_shares: "Shares",
    th_window_share: "Participación",
    th_last_seen: "Última vez",
    blocks_heading: "Bloques recientes",
    blocks_sub: "Las recompensas van directo a tu billetera y se desbloquean tras ~180 días (25,920 bloques).",
    blocks_empty: "Aún no se han minado bloques.",
    th_block: "Bloque",
    th_reward: "Recompensa",
    th_maturity: "Madurez",
    th_status: "Estado",
    status_spendable: "Disponible",
    status_days_left: "~{days}d rest.",
    connect_heading: "Conecta tu Mac o portátil Linux",
    connect_sub: "Ejecuta tu propio nodo Bitcoin Knots + gateway DATUM para construir tus propias plantillas de bloque, con pagos sin custodia y comisiones más bajas.",
    connect_addr_placeholder: "Dirección de pago bc1q...",
    connect_worker_placeholder: "Nombre (opcional)",
    mode_arc_pool: "Arc Pool",
    mode_solo: "Solo / Propio",
    mode_custom_pool: "Otro Pool",
    mode_desc_pool: "Las comisiones directas de DATUM siguen por debajo de hosted Stratum: 0% vs 1.00% durante el mes de lanzamiento, luego 1.00% vs 1.50%.",
    mode_desc_solo: "Modo solo DATUM sin pool · 0% comisión · recompensa completa al encontrar bloque (alta varianza).<br>Construye plantillas en tu propio nodo.",
    mode_desc_custom: "Conéctate a cualquier pool DATUM de terceros · sin bloqueo.<br>Ingresa el host, puerto y clave pública DATUM (128 hex) abajo.",
    solo_local_gateway_tip: "El gateway local escucha en <code>127.0.0.1:23334</code> para mineros locales — abre un puerto público antes de alquilar hashrate remoto.",
    addr_valid: "Dirección {label} válida.",
    rentals_summary: "¿Alquilas hashrate? TideHash primero, MRR como respaldo",
    rental_tidehash_title: "TideHash — Alquiler recomendado para DATUM",
    rental_tidehash_body: "TideHash es un mercado de pujas de hashrate Blake2b (XBT): alquila en <a class='rental-link' href='https://tidehash.com/' target='_blank' rel='noopener noreferrer'>tidehash.com ↗</a> y apúntalo a tu propio gateway DATUM. Tu nodo sigue construyendo las plantillas de bloque; no necesitas cuenta ni saldo prepago.",
    rental_mrr_title: "MiningRigRentals (MRR) — Respaldo con hosted Stratum",
    mrr_prompt: "Ruta de entrada y respaldo alojados con trabajos de plantilla Arc-built. Las shares de respaldo se facturan a la tarifa de hosted Stratum.",
    rental_fee_compare: "Comisiones por defecto: DATUM 0% durante el mes de lanzamiento, luego 1.00%. Hosted Stratum 1.00%, luego 1.50%.",
    preview_details: "Ver comando y detalles del endpoint",
    detail_pool_endpoint: "Endpoint del Pool",
    detail_pool_fee: "Comisión del Pool",
    fee_base: "{pct}% base",
    loading: "Cargando...",

    my_welcome_title: "Revisa tu nodo",
    my_welcome_sub: "Ingresa el código de vinculación de tu instalador para ver tu conexión y datos de minería.",
    my_code_invalid: "Ingresa un código válido como ARC-7K2M.",
    my_code_not_found: 'No se encontró el código {code}. Ejecuta "arc-node link" en tu dispositivo.',
    my_rate_limited: "Pausa breve — se reanudará automáticamente.",
    my_load_error: "No se pudo cargar el estado del nodo ahora.",
    my_conn_interrupted: "Conexión interrumpida — reintentando automáticamente.",
    my_stale_note: 'Última actualización {age}. Ejecuta "arc-node link" para actualizar.',
    my_meta_device: "Dispositivo",
    my_meta_payout: "Pago",
    my_meta_updated: "Actualizado",
    my_default_device: "Mi portátil",

    hero_pill_attention: "Requiere atención",
    hero_title_attention: "Tu nodo requiere atención",
    hero_sub_attention: "Uno de tus servicios locales está pausado. Revisa el paso de abajo para reiniciarlo.",
    hero_pill_syncing: "Sincronizando · {pct}%",
    hero_title_connected: "Tu nodo está conectado",
    hero_sub_syncing: "Terminando la sincronización inicial en segundo plano. Todo está listo.",
    hero_pill_active: "Minería activa",
    hero_title_mining: "Estás minando Bitcoin",
    hero_sub_mining: "Tu nodo está sincronizado, conectado y enviando shares en vivo.",
    hero_sub_mining_solo: "Tu nodo está sincronizado, conectado y hasheando en vivo.",
    hero_pill_ready: "Listo para minar",
    hero_title_ready: "Tu nodo está listo",
    hero_sub_ready: "Apunta tu hashrate con los datos de abajo para empezar.",

    checklist_heading: "Estado de conexión",
    checklist_count: "{ready} de 4 listos",
    step1_title: "Nodo Bitcoin",
    step1_paused_badge: "Pausado",
    step1_paused_desc: "Tu nodo de Bitcoin está pausado.",
    step1_synced_badge: "Sincronizado",
    step1_synced_desc: "Al día en el bloque #{height}.",
    step1_syncing_desc: "Sincronizando silenciosamente en segundo plano.",
    step2_title: "Gateway de Minería",
    step2_offline_badge: "Desconectado",
    step2_offline_desc: "Tu gateway de minería no está activo.",
    step2_connected_badge: "Conectado",
    step2_connected_solo: "Conectado directo a tu nodo (modo Solo, 0% comisión).",
    step2_connected_pool: "Conectado a Arc Mining Pool. Las comisiones vigentes de DATUM y hosted Stratum aparecen en el banner en vivo.",
    step2_connecting_badge: "Conectando",
    step2_connecting_desc: "Conectando a Arc Mining Pool...",
    step3_title: "Conexión de Hashrate",
    step3_ready_badge: "Listo",
    step3_ready_desc: "Listo para recibir hashrate. Copia tus datos abajo.",
    step3_starting_badge: "Iniciando",
    step3_starting_desc: "Preparando tu puerto de minería...",
    step3_not_ready_badge: "No listo",
    step3_not_ready_desc: "Inicia primero tu nodo y gateway.",
    step4_title: "Minería en Vivo",
    step4_active_badge: "Activa",
    step4_active_desc: "{ths} TH/s · {shares} share(s) válidos en los últimos 10 minutos.",
    step4_waiting_badge: "Esperando",
    step4_waiting_desc: "Esperando tu primer share.",
    run_to_restart: "Ejecuta para reiniciar:",

    point_heading: "Apunta tu hashrate",
    point_sub: "Pega estos datos en MiningRigRentals (Blake2b), TideHash o tu minero.",
    kv_pool_host: "Host:Puerto",
    kv_port: "Puerto",
    kv_worker: "Worker",
    kv_password: "Contraseña",
    host_local: "Este dispositivo (local)",
    host_badge_local: "Solo local",
    host_badge_mrr: "Listo para MRR",
    host_local_guardrail: "Mercados remotos como MiningRigRentals (MRR) no pueden conectarse directamente a un equipo local. Cambia a un endpoint público/reenviado, un nodo en la nube o la dirección alojada de Arc antes de alquilar hash.",
    host_local_tooltip: "Los mercados remotos requieren un host y puerto accesibles públicamente.",
    host_local_copy_warn: "Dirección solo local — no la pegues en alquileres remotos de MRR.",
    rental_tip_live: '<strong>Consejo de alquiler:</strong> Mantén tus ofertas Blake2b en o por debajo de la mediana P50 en vivo de <strong>{p50} sats/TH/day</strong> para márgenes saludables. <a href="https://arc-hash-index.vercel.app/" target="_blank" rel="noopener noreferrer">Arc Hash Index →</a>',
    rental_tip_fallback: '<strong>Consejo de alquiler:</strong> Consulta la mediana P50 en vivo de Blake2b en <a href="https://arc-hash-index.vercel.app/" target="_blank" rel="noopener noreferrer">Arc Hash Index →</a> antes de ofertar.',

    activity_heading: "Actividad de minería",
    activity_view_pool: "Ver pool →",
    stat_hashrate: "Hashrate",
    stat_valid_shares: "Shares válidos",
    stat_reward_unlock: "Desbloqueo",
    stat_days_180: "~180 días",
    tech_details: "Detalles técnicos",
    detail_block_height: "Altura de bloque",
    detail_node_version: "Versión del nodo",
    detail_gateway: "Gateway",
    detail_mode_fee: "Modo / Comisión",
    mode_solo_fee: "Solo · 0% comisión",
    mode_pool_fee: "Arc Pool · DATUM launch fee",

    qr_title: "QR de conexión",
    qr_sub: "Escanea con tu minero Blake2b",

    time_just_now: "Ahora mismo",
    time_sec_ago: "hace {n}s",
    time_min_ago: "hace {n}m",
    time_hr_ago: "hace {n}h",

    status_offline: "Sin conexión",
    hero_title_offline: "Tu nodo está sin conexión",
    hero_sub_offline: 'Última señal: {age}. Inicia tu nodo o ejecuta "arc-node watch" en tu dispositivo para reconectar.',
    step1_offline_desc: "Última conexión {age} en el bloque #{height}.",
    step2_offline_heartbeat: "Señal de la pasarela en pausa ({age}).",
    step3_offline_desc: "Inicia tu nodo o túnel antes de apuntar hashrate.",
    step4_offline_desc: "Nodo sin conexión · Última actualización {age}.",

    ext_pool_connected: "Conectado a {name}",
    ext_pool_configured: "Configurado para {name}",
    ext_pool_desc_node: "Construyendo plantillas en tu nodo. Los pagos y el historial de shares están en el sitio del pool.",
    ext_pool_desc_dash: "{worker} · Los pagos y el historial de shares se consultan en el sitio del pool.",
    ext_pool_solo_connected: "Solo / Autoalojado · Conectado",
    ext_pool_solo_label: "Solo / Autoalojado",
    ext_pool_solo_host: "Nodo local (0% comisión)",
    ext_pool_solo_desc: "{worker} · Minando en modo Solo en tu nodo (fuera de Arc Pool).",
    ext_pool_visit: "Visitar Pool ↗",
    ext_pool_fee_label: "Pool externo",
    step2_connected_ext: "Conectado a {endpoint} — construyendo plantillas de bloque en tu nodo.",
    tip_ext_pool_node: "Tu nodo construye sus propias plantillas de bloque vía DATUM y envía shares a este pool externo. Abre el sitio del pool para ver tus pagos e historial.",
    tip_ext_pool_dash: "Tu nodo emparejado está minando fuera de Arc Pool. ArcXBT nunca te bloquea — visita el sitio del pool para ver pagos e historial de shares.",

    mode_desc_custom_node: "Modo DATUM sin ataduras · Apunta tu hash a tu nodo abajo, que reenvía shares al pool que elijas.<br>Cambia de pool cuando quieras con un solo comando.",
    switch_strip_label: "Tu nodo está actualmente en {current}. Ejecuta para cambiar a {target}:",
    mode_label_solo: "modo Solo",
    mode_label_arc: "Arc Pool",
    btn_copy_switch: "Copiar comando",
    custom_host_placeholder: "Host del pool (ej. datum.lazarus-xbt.xyz)",
    custom_port_placeholder: "Puerto",
    custom_pubkey_placeholder: "Clave pública DATUM del pool (128 caracteres hex)",
    custom_url_placeholder: "URL del sitio del pool (opcional, ej. https://pool.lazarus-xbt.xyz)",
    custom_hint_default: "Ingresa el host, puerto y clave pública de 128 hex de cualquier pool DATUM para copiar el comando de cambio.",
    custom_err_host: "Ingresa el nombre de host del pool DATUM externo.",
    custom_err_pubkey: "La clave pública DATUM debe tener 128 caracteres hex ({len}/128).",
    custom_ok_ready: "Listo: {endpoint} · Ejecuta el comando copiado en tu nodo para cambiar de pool.",
    custom_hint_pubkey: "Pega la clave pública DATUM de 128 hex del pool para completar el comando.",

    safe_checking: "Verificando conexión Stratum externa...",
    safe_verified: "✓ Verificado en vivo — Seguro para alquilar hash{lat}",
    safe_blocked: "Aún no está listo para MRR",
    btn_test_conn: "Probar conexión",
    btn_testing: "Probando...",
    gate_sync_solo: "Sincronización completa",
    gate_sync_pool: "Pool sincronizado",
    gate_tpl_solo: "Sirviendo plantillas",
    gate_tpl_pool: "Plantillas DATUM",
    gate_stratum: "Handshake Stratum externo",
    badge_unverified: "Sin verificar",
    badge_verifying: "Verificando...",

    stage_connected: "Conectado",
    stage_job_ready: "Trabajo listo",
    stage_hashing_live: "Minando en vivo",
    stage_shares_flowing: "Shares fluyendo",
    stage_stale: "Inactivo / Reconectando",
    step4_waiting_session: "Esperando hash · {shares} shares de sesión aceptados.",
    step4_handshake_badge: "Handshake",
    step4_handshake_desc: "Handshake del minero recibido. Esperando el primer trabajo.",
    step4_templates_desc: "Conectado · Recibiendo plantillas de bloque en vivo.",

    ai_strip_title: "¿Necesitas ayuda? Guíame con IA",
    ai_strip_sub_pool: "Pre-llena un prompt redactado (sin claves ni tokens) para recibir ayuda paso a paso.",
    ai_strip_sub_node: "Pre-llena un resumen redactado (sin claves ni tokens) para recibir ayuda paso a paso.",
    btn_ask_ai: "Pregunta a tu IA",

    stat_valid_shares_24h: "Shares válidos (24h)",
    stat_valid_shares_14d: "Shares válidos (14d)",
    stat_peak_ths: "Pico {ths} TH/s",
    stat_this_session: "{n} en esta sesión",
    tip_rolling_shares: "Shares acumulados enviados por tu nodo entre sesiones y reinicios (ventana TIDES de 14 días). El cálculo exacto de pagos se consulta en el sitio del pool.",
  },

  fr: {
    nav_my_node: "Mon Nœud",
    nav_pool: "Pool",
    nav_guide: "Guide",
    read_tech_guide: "Lire le Guide Technique →",
    tip_local_host: "Les adresses locales (<code>127.0.0.1</code> / LAN) ne fonctionnent que pour les mineurs locaux ou sur le même réseau. Les locations distantes (TideHash ou MRR) nécessitent une IP publique, une redirection de port, un tunnel ou un VPS.",
    tip_mode_switch: "Arc Pool lisse la variance. Le mode Solo conserve la récompense complète du bloc avec une haute variance. Changer d'onglet ne modifie pas la configuration d'un nœud distant.",
    tip_reward_unlock: "Selon le consensus XBT, les récompenses coinbase minées se débloquent après 25 920 blocs (~180 jours).",
    theme_dark: "Sombre",
    theme_light: "Clair",
    btn_refresh: "Actualiser",
    btn_lookup: "Rechercher",
    btn_view_node: "Voir le Nœud",
    btn_copy: "Copier",
    btn_copied: "Copié",
    btn_failed: "Échec",
    btn_qr_code: "Code QR",
    btn_done: "Fermer",
    btn_show_all: "Tout voir",
    btn_copy_setup: "Copier la commande",
    settings_aria: "Langue",
    lang_heading: "Langue",

    footer_tagline: "ArcXBT · Non dépositaire · Aucune clé privée stockée",
    footer_open_source: "Open source",

    launch_banner: "ARC MINING POOL · DATUM {datum} · STRATUM {stratum}",
    pool_title: "Arc Mining Pool",
    pool_subtitle: "Minage Bitcoin (Blake2b) simple et non dépositaire. Les récompenses vont directement dans votre portefeuille.",
    pool_lookup_placeholder: "Code d'appairage (ARC-XXXX) ou adresse bc1q...",
    pool_lookup_error: "Entrez un code comme ARC-7K2M ou une adresse Bitcoin/XBT valide (bc1q..., bc1p..., 1..., 3...).",
    pool_status_connecting: "Connexion",
    pool_status_live: "Pool en direct",
    pool_status_preview: "Aperçu",
    pool_status_offline: "Hors ligne",
    kpi_hashrate: "Hashrate du Pool",
    kpi_miners: "Mineurs actifs",
    kpi_blocks: "Blocs minés",
    workers_heading: "Mineurs actifs",
    workers_sub: "Hashrate en direct (10 min) et shares acceptés",
    workers_filtered: "Filtré sur {addr}",
    workers_empty: "Aucun mineur actif au cours des 10 dernières minutes.",
    th_worker: "Worker",
    th_address: "Adresse",
    th_hashrate: "Hashrate",
    th_shares: "Shares",
    th_window_share: "Part de fenêtre",
    th_last_seen: "Vu",
    blocks_heading: "Blocs récents",
    blocks_sub: "Les récompenses vont directement vers votre portefeuille et se débloquent après ~180 jours (25 920 blocs).",
    blocks_empty: "Aucun bloc miné pour le moment.",
    th_block: "Bloc",
    th_reward: "Récompense",
    th_maturity: "Maturité",
    th_status: "Statut",
    status_spendable: "Disponible",
    status_days_left: "~{days}j rest.",
    connect_heading: "Connectez votre Mac ou portable Linux",
    connect_sub: "Exécutez votre propre nœud Bitcoin Knots + passerelle DATUM pour construire vos propres modèles de blocs, avec des paiements non dépositaires et des frais plus bas.",
    connect_addr_placeholder: "Adresse de paiement bc1q...",
    connect_worker_placeholder: "Nom (optionnel)",
    mode_arc_pool: "Arc Pool",
    mode_solo: "Solo / Auto-hébergé",
    mode_custom_pool: "Autre Pool",
    mode_desc_pool: "Les frais directs DATUM restent inférieurs à hosted Stratum : 0% vs 1.00% pendant le mois de lancement, puis 1.00% vs 1.50%.",
    mode_desc_solo: "Mode solo DATUM sans pool · 0% frais · récompense complète sur un bloc trouvé (haute variance).<br>Construit les modèles sur votre nœud.",
    mode_desc_custom: "Connectez-vous à n'importe quel pool DATUM tiers · sans verrouillage.<br>Saisissez l'hôte, le port et la clé publique DATUM (128 hex) ci-dessous.",
    solo_local_gateway_tip: "La passerelle locale écoute sur <code>127.0.0.1:23334</code> pour les mineurs locaux — exposez un port public avant de louer du hashrate à distance.",
    addr_valid: "Adresse {label} valide.",
    rentals_summary: "Location de hashrate ? TideHash d'abord, MRR en secours",
    rental_tidehash_title: "TideHash — Location recommandée pour DATUM",
    rental_tidehash_body: "TideHash est un marché d'enchères pour le hashrate Blake2b (XBT) : louez sur <a class='rental-link' href='https://tidehash.com/' target='_blank' rel='noopener noreferrer'>tidehash.com ↗</a> et pointez-le vers votre propre passerelle DATUM. Votre nœud construit toujours les modèles de blocs ; aucun compte ni solde prépayé n'est requis.",
    rental_mrr_title: "MiningRigRentals (MRR) — Secours hosted Stratum",
    mrr_prompt: "Passerelle d'entrée et de secours hébergée avec des tâches de modèle Arc-built. Les shares de secours sont facturées au tarif hosted Stratum.",
    rental_fee_compare: "Frais par défaut : DATUM 0% pendant le mois de lancement, puis 1.00%. Hosted Stratum 1.00%, puis 1.50%.",
    preview_details: "Aperçu de la commande et du serveur",
    detail_pool_endpoint: "Adresse du Pool",
    detail_pool_fee: "Frais du Pool",
    fee_base: "{pct}% de base",
    loading: "Chargement...",

    my_welcome_title: "Vérifiez votre nœud",
    my_welcome_sub: "Saisissez le code d'appairage affiché par l'installateur pour voir votre connexion en direct.",
    my_code_invalid: "Veuillez saisir un code valide comme ARC-7K2M.",
    my_code_not_found: 'Code {code} introuvable. Lancez « arc-node link » sur votre appareil.',
    my_rate_limited: "Pause temporaire — reprise automatique imminente.",
    my_load_error: "Impossible de charger l'état du nœud pour l'instant.",
    my_conn_interrupted: "Connexion interrompue — nouvelle tentative automatique.",
    my_stale_note: 'Dernière mise à jour {age}. Lancez « arc-node link » pour actualiser.',
    my_meta_device: "Appareil",
    my_meta_payout: "Paiement",
    my_meta_updated: "Mis à jour",
    my_default_device: "Mon ordinateur",

    hero_pill_attention: "Action requise",
    hero_title_attention: "Votre nœud nécessite attention",
    hero_sub_attention: "L'un de vos services locaux est en pause. Suivez l'étape ci-dessous pour le redémarrer.",
    hero_pill_syncing: "Synchronisation · {pct}%",
    hero_title_connected: "Votre nœud est connecté",
    hero_sub_syncing: "Synchronisation initiale en cours en arrière-plan. Tout est prêt.",
    hero_pill_active: "Minage actif",
    hero_title_mining: "Vous minez du Bitcoin",
    hero_sub_mining: "Votre nœud est synchronisé, connecté et envoie des shares en direct.",
    hero_sub_mining_solo: "Votre nœud est synchronisé, connecté et hache en direct.",
    hero_pill_ready: "Prêt à miner",
    hero_title_ready: "Votre nœud est prêt",
    hero_sub_ready: "Pointez votre hashrate avec les paramètres ci-dessous pour commencer.",

    checklist_heading: "État de la connexion",
    checklist_count: "{ready} sur 4 prêts",
    step1_title: "Nœud Bitcoin",
    step1_paused_badge: "En pause",
    step1_paused_desc: "Votre nœud Bitcoin est en pause.",
    step1_synced_badge: "Synchronisé",
    step1_synced_desc: "À jour au bloc #{height}.",
    step1_syncing_desc: "Synchronisation discrète en arrière-plan.",
    step2_title: "Passerelle de Minage",
    step2_offline_badge: "Hors ligne",
    step2_offline_desc: "Votre passerelle de minage est arrêtée.",
    step2_connected_badge: "Connectée",
    step2_connected_solo: "Connectée directement à votre nœud (mode Solo, 0% frais).",
    step2_connected_pool: "Connectée à Arc Mining Pool. Les frais DATUM et hosted Stratum en vigueur apparaissent dans le bandeau en direct.",
    step2_connecting_badge: "Connexion",
    step2_connecting_desc: "Connexion à Arc Mining Pool...",
    step3_title: "Connexion Hashrate",
    step3_ready_badge: "Prête",
    step3_ready_desc: "Prête à recevoir du hashrate. Copiez vos paramètres ci-dessous.",
    step3_starting_badge: "Démarrage",
    step3_starting_desc: "Préparation de votre port de minage...",
    step3_not_ready_badge: "Non prête",
    step3_not_ready_desc: "Démarrez d'abord votre nœud et la passerelle.",
    step4_title: "Minage en Direct",
    step4_active_badge: "Actif",
    step4_active_desc: "{ths} TH/s · {shares} share(s) valides sur les 10 dernières minutes.",
    step4_waiting_badge: "En attente",
    step4_waiting_desc: "En attente de votre premier share.",
    run_to_restart: "Exécuter pour redémarrer :",

    point_heading: "Pointer votre hashrate",
    point_sub: "Collez ces paramètres dans MiningRigRentals (Blake2b), TideHash ou votre mineur.",
    kv_pool_host: "Hôte:Port",
    kv_port: "Port",
    kv_worker: "Worker",
    kv_password: "Mot de passe",
    host_local: "Cet appareil (local)",
    host_badge_local: "Local uniquement",
    host_badge_mrr: "Prêt pour MRR",
    host_local_guardrail: "Les places de marché distantes comme MiningRigRentals (MRR) ne peuvent pas joindre un ordinateur local directement. Utilisez un endpoint public/redirigé, un nœud cloud ou l'adresse hébergée d'Arc avant de louer du hash.",
    host_local_tooltip: "Les places de marché distantes nécessitent un hôte et un port accessibles publiquement.",
    host_local_copy_warn: "Adresse locale uniquement — ne pas coller dans une location MRR distante.",
    rental_tip_live: '<strong>Conseil location :</strong> Gardez vos offres Blake2b à la médiane P50 en direct de <strong>{p50} sats/TH/day</strong> ou moins pour des marges saines. <a href="https://arc-hash-index.vercel.app/" target="_blank" rel="noopener noreferrer">Arc Hash Index →</a>',
    rental_tip_fallback: '<strong>Conseil location :</strong> Vérifiez la médiane P50 Blake2b en direct sur <a href="https://arc-hash-index.vercel.app/" target="_blank" rel="noopener noreferrer">Arc Hash Index →</a> avant de louer.',

    activity_heading: "Activité de minage",
    activity_view_pool: "Voir le pool →",
    stat_hashrate: "Hashrate",
    stat_valid_shares: "Shares valides",
    stat_reward_unlock: "Déblocage",
    stat_days_180: "~180 jours",
    tech_details: "Détails techniques",
    detail_block_height: "Hauteur de bloc",
    detail_node_version: "Version du nœud",
    detail_gateway: "Passerelle",
    detail_mode_fee: "Mode / Frais",
    mode_solo_fee: "Solo · 0% frais",
    mode_pool_fee: "Arc Pool · barème de frais affiché en direct",

    qr_title: "Code QR de connexion",
    qr_sub: "Scannez avec votre mineur Blake2b",

    time_just_now: "À l'instant",
    time_sec_ago: "il y a {n}s",
    time_min_ago: "il y a {n}m",
    time_hr_ago: "il y a {n}h",

    status_offline: "Hors ligne",
    hero_title_offline: "Votre nœud est hors ligne",
    hero_sub_offline: 'Dernier signal : {age}. Démarrez votre nœud ou lancez « arc-node watch » sur votre appareil pour vous reconnecter.',
    step1_offline_desc: "Vu pour la dernière fois {age} au bloc #{height}.",
    step2_offline_heartbeat: "Signal de la passerelle en pause ({age}).",
    step3_offline_desc: "Démarrez votre nœud ou tunnel avant de pointer du hashrate.",
    step4_offline_desc: "Nœud hors ligne · Dernière mise à jour {age}.",

    ext_pool_connected: "Connecté à {name}",
    ext_pool_configured: "Configuré pour {name}",
    ext_pool_desc_node: "Construction des modèles sur votre nœud. Les paiements et l'historique des shares sont sur le site du pool.",
    ext_pool_desc_dash: "{worker} · Les paiements et l'historique des shares sont suivis sur le site du pool.",
    ext_pool_solo_connected: "Solo / Auto-hébergé · Connecté",
    ext_pool_solo_label: "Solo / Auto-hébergé",
    ext_pool_solo_host: "Nœud local (0% frais)",
    ext_pool_solo_desc: "{worker} · Minage en mode Solo sur votre nœud (hors Arc Pool).",
    ext_pool_visit: "Voir le Pool ↗",
    ext_pool_fee_label: "Pool externe",
    step2_connected_ext: "Connecté à {endpoint} — construction des modèles de bloc sur votre nœud.",
    tip_ext_pool_node: "Votre nœud construit ses propres modèles de bloc via DATUM et soumet des shares à ce pool tiers. Ouvrez le site du pool pour voir vos paiements et votre historique.",
    tip_ext_pool_dash: "Votre nœud associé mine en dehors d'Arc Pool. ArcXBT ne vous enferme jamais — visitez le site du pool pour voir les paiements et l'historique.",

    mode_desc_custom_node: "Mode DATUM sans verrouillage · Pointez votre hash vers votre nœud ci-dessous, qui transmet les shares au pool de votre choix.<br>Changez de pool à tout moment en une commande.",
    switch_strip_label: "Votre nœud est actuellement sur {current}. Exécutez pour passer sur {target} :",
    mode_label_solo: "le mode Solo",
    mode_label_arc: "Arc Pool",
    btn_copy_switch: "Copier la commande",
    custom_host_placeholder: "Hôte du pool (ex. datum.lazarus-xbt.xyz)",
    custom_port_placeholder: "Port",
    custom_pubkey_placeholder: "Clé publique DATUM du pool (128 caractères hex)",
    custom_url_placeholder: "URL du site du pool (optionnel, ex. https://pool.lazarus-xbt.xyz)",
    custom_hint_default: "Entrez l'hôte, le port et la clé publique 128 hex de n'importe quel pool DATUM pour copier la commande.",
    custom_err_host: "Entrez le nom d'hôte du pool DATUM externe.",
    custom_err_pubkey: "La clé publique DATUM doit contenir 128 caractères hex ({len}/128).",
    custom_ok_ready: "Prêt : {endpoint} · Exécutez la commande copiée sur votre nœud pour changer de pool.",
    custom_hint_pubkey: "Collez la clé publique DATUM 128 hex du pool pour compléter la commande.",

    safe_checking: "Vérification du handshake Stratum externe...",
    safe_verified: "✓ Vérifié en direct — Prêt pour la location{lat}",
    safe_blocked: "Pas encore prêt pour MRR",
    btn_test_conn: "Tester la connexion",
    btn_testing: "Test en cours...",
    gate_sync_solo: "Synchronisation terminée",
    gate_sync_pool: "Pool synchronisé",
    gate_tpl_solo: "Modèles actifs",
    gate_tpl_pool: "Modèles DATUM",
    gate_stratum: "Handshake Stratum externe",
    badge_unverified: "Non vérifié",
    badge_verifying: "Vérification...",

    stage_connected: "Connecté",
    stage_job_ready: "Travail prêt",
    stage_hashing_live: "Hashage en direct",
    stage_shares_flowing: "Shares en cours",
    stage_stale: "Inactif / Reconnexion",
    step4_waiting_session: "En attente de hash · {shares} shares de session acceptés.",
    step4_handshake_badge: "Handshake",
    step4_handshake_desc: "Handshake du mineur reçu. En attente du premier travail.",
    step4_templates_desc: "Connecté · Réception des modèles de bloc en direct.",

    ai_strip_title: "Besoin d'aide ? Guidez-moi avec l'IA",
    ai_strip_sub_pool: "Pré-remplit un prompt anonymisé (sans clés ni jetons) pour vous guider étape par étape.",
    ai_strip_sub_node: "Pré-remplit un résumé anonymisé (sans clés ni jetons) pour vous guider étape par étape.",
    btn_ask_ai: "Demander à votre IA",

    stat_valid_shares_24h: "Shares valides (24h)",
    stat_valid_shares_14d: "Shares valides (14j)",
    stat_peak_ths: "Pic {ths} TH/s",
    stat_this_session: "{n} cette session",
    tip_rolling_shares: "Shares cumulés soumis par votre nœud à travers les sessions et redémarrages (fenêtre TIDES de 14 jours). La pondération exacte des paiements est suivie sur le site du pool.",
  },
};

let currentLang = "en";

export function getLang() {
  return currentLang;
}

function loadStoredLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED.includes(saved)) return saved;
  } catch {
    // Ignore storage restriction
  }
  return "en";
}

export function setLang(lang) {
  currentLang = SUPPORTED.includes(lang) ? lang : "en";
  document.documentElement.lang = currentLang;
  try {
    localStorage.setItem(STORAGE_KEY, currentLang);
  } catch {
    // Ignore storage restriction
  }
  return currentLang;
}

export function t(key, vars = null) {
  const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en;
  let str = dict[key] ?? TRANSLATIONS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function applyTranslations(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  });
  root.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const key = el.getAttribute("data-i18n-html");
    if (key) el.innerHTML = t(key);
  });
  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key));
  });
  root.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key) el.setAttribute("aria-label", t(key));
  });
}

export function initLanguageMenu(onLangChange) {
  currentLang = loadStoredLang();
  document.documentElement.lang = currentLang;

  const btn = document.getElementById("settings-btn");
  const menu = document.getElementById("lang-menu");
  if (!btn || !menu) {
    applyTranslations();
    return;
  }

  const options = Array.from(menu.querySelectorAll("[data-lang]"));

  function syncMenuState() {
    options.forEach((opt) => {
      const active = opt.getAttribute("data-lang") === currentLang;
      opt.classList.toggle("is-active", active);
      opt.setAttribute("aria-checked", String(active));
    });
  }

  function closeMenu() {
    menu.classList.add("hidden");
    btn.setAttribute("aria-expanded", "false");
  }

  function openMenu() {
    syncMenuState();
    menu.classList.remove("hidden");
    btn.setAttribute("aria-expanded", "true");
  }

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.classList.contains("hidden")) {
      openMenu();
    } else {
      closeMenu();
    }
  });

  options.forEach((opt) => {
    opt.addEventListener("click", () => {
      const chosen = opt.getAttribute("data-lang");
      setLang(chosen);
      syncMenuState();
      applyTranslations();
      closeMenu();
      if (typeof onLangChange === "function") onLangChange(currentLang);
    });
  });

  document.addEventListener("click", (e) => {
    if (!menu.classList.contains("hidden") && !menu.contains(e.target) && e.target !== btn) {
      closeMenu();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.classList.contains("hidden")) {
      closeMenu();
      btn.focus();
    }
  });

  syncMenuState();
  applyTranslations();
  initTooltips();
}

function initTooltips() {
  const wraps = Array.from(document.querySelectorAll(".tip-wrap"));
  if (wraps.length === 0) return;

  function closeAll(exceptWrap = null) {
    wraps.forEach((w) => {
      if (w === exceptWrap) return;
      const b = w.querySelector(".tip-btn");
      const p = w.querySelector(".tip-popover");
      if (p) p.classList.add("hidden");
      if (b) b.setAttribute("aria-expanded", "false");
    });
  }

  wraps.forEach((wrap) => {
    const btn = wrap.querySelector(".tip-btn");
    const pop = wrap.querySelector(".tip-popover");
    if (!btn || !pop) return;

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = pop.classList.contains("hidden");
      closeAll(willOpen ? wrap : null);
      pop.classList.toggle("hidden", !willOpen);
      btn.setAttribute("aria-expanded", String(willOpen));
    });
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".tip-wrap")) {
      closeAll();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAll();
    }
  });
}
