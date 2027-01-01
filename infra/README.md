# Hosting & Cloud Portability Architecture (Vercel dashboard + Lightsail pool)

**Primary pool host:** AWS Lightsail **$44** plan. See [`docs/WEEKEND_LAUNCH.md`](../docs/WEEKEND_LAUNCH.md), [`docs/LIGHTSAIL.md`](../docs/LIGHTSAIL.md), and [`docs/DECISIONS.md`](../docs/DECISIONS.md). The Terraform below is a secondary EC2 sketch, not the weekend launch path.

Arc Pool is DATUM-first. Hosted Stratum is the on-ramp and failover, labelled **Arc-built template**.

The dashboard stays on Vercel at `pool.arcxbt.com`. DNS for `datum.arcxbt.com`, `api.pool.arcxbt.com`, and `stratum.arcxbt.com` is A records to the Lightsail static IP.

## Component Placement Matrix

| Component | Protocol / State | Rapid Prototyping (Vercel) | Weekend / long-term host |
| :--- | :--- | :--- | :--- |
| **Web Dashboard (`public/`)** | Static HTML/CSS/JS | **Vercel Static Hosting** (`vercel.json`) at `pool.arcxbt.com` | Stays on Vercel for launch. Amplify / S3+CloudFront / ECS remain later options. |
| **Dashboard API Proxy (`/api/stats`)** | Stateless HTTPS BFF | **Vercel Serverless Function** (`api/stats.js`) | Proxies to `https://api.pool.arcxbt.com` |
| **Pool Telemetry API (`pool-server/db_logger.py`)** | HTTP + SQLite WAL | Hosted on Lightsail, proxied via Caddy | **Lightsail** loopback `:8080`, public HTTPS on `api.pool.arcxbt.com` |
| **Public DATUM pool (`ratum-prime`)** | Persistent TCP `23335` | *Not supported on serverless* | **Lightsail** `datum.arcxbt.com:23335` |
| **Hosted Stratum (`ratum-gateway`)** | Persistent TCP `23334` | *Not supported on serverless* | **Lightsail** `stratum.arcxbt.com:23334` (`arc-standard`, Arc-built template). `:23337` reserved for `knots-filtered`. |
| **Bitcoin Knots 29.4.3** | P2P + Loopback JSON-RPC `127.0.0.1:8332` | *Not supported on serverless* | **Lightsail**, pruned `prune=20000`, no `txindex` |

---

## Path A — Rapid Prototyping on Vercel (5 Minutes)

1. Import `johanf11/Arc_Mining_MVP` into Vercel (uses root [`vercel.json`](../vercel.json)).
2. Leave `POOL_API_URL` blank initially to preview the dashboard immediately in `PROTOTYPE MODE` (`api/stats.js` serves sample data, including the dated DATUM / hosted Stratum fee schedule).
3. Once the Lightsail pool backend is live, set `POOL_API_URL=https://api.pool.arcxbt.com` and `ALLOW_PROTOTYPE_FALLBACK=false` in Vercel Environment Variables and redeploy. Keep `pool.arcxbt.com` on Vercel.
4. On the Lightsail host, set `ARC_POOL_CORS_ORIGINS` to the exact deployed frontend origins (`https://pool.arcxbt.com,https://pool-server.vercel.app`) and keep `ARC_POOL_INGEST_TOKEN` configured. Never use `*`; the backend rejects the wildcard and fails closed on ingestion when the token is empty.

---

## Path B — Weekend launch on Lightsail (primary)

Follow [`docs/WEEKEND_LAUNCH.md`](../docs/WEEKEND_LAUNCH.md). One Ubuntu instance on the $44 plan runs:

- pruned Knots (`prune=20000`, no `txindex`)
- public DATUM `ratum-prime` on `:23335`
- hosted `ratum-prime` on loopback `:23336`
- hosted Stratum `arc-standard` on `:23334`
- telemetry API + Caddy

Open Lightsail firewall ports `22`, `80`, `443`, `23335`, `23334`, and optionally `8333`. Keep `8332`, `8080`, stats ports, `23336`, and reserved `23337` closed.

---

## Path C — Secondary EC2 / Terraform sketch

### 1. Provision AWS Pool Node (+ Optional S3/CloudFront Frontend)

```bash
cd infra/aws/terraform
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars (region, instance_type, optional ssh_allowed_cidrs, enable_static_web_cdn)

terraform init
terraform plan
terraform apply
```

Security posture intended by Terraform:

- **TCP `23335`**: Open for downstream DATUM `ratum-gateway` clients.
- **TCP `23334`**: Hosted Stratum on-ramp/failover, if this secondary path is used later.
- **TCP `8332` (Knots JSON-RPC)**: **Never exposed** in any AWS Security Group (bound strictly to `127.0.0.1`).
- **SSH (`22`)**: Closed by default; manage instances via **AWS Systems Manager Session Manager (SSM)** using the attached IAM instance profile (`AmazonSSMManagedInstanceCore`), or explicitly restrict `ssh_allowed_cidrs`.
- **Storage**: Dedicated encrypted `gp3` EBS volume for pruned Knots chainstate and SQLite pool metrics.

This Terraform path is secondary. It is not required for the weekend Lightsail launch.

### 2. Transfer Frontend from Vercel → AWS (later, optional)

`pool.arcxbt.com` stays on Vercel for launch. Later drop-in AWS targets for `public/`:

1. **AWS Amplify**: Connect the GitHub repo directly — Amplify picks up root [`amplify.yml`](../amplify.yml) and configure a rewrite rule `/api/<*>` → `https://<aws-pool-api>/api/<*>`.
2. **AWS S3 + CloudFront**: Set `enable_static_web_cdn = true` in `terraform.tfvars` and sync `aws s3 sync public/ s3://<bucket>/ --delete`.
3. **AWS EC2 / ECS Containers**: Run `docker compose -f infra/aws/docker-compose.aws.yml up -d --build` (serves `web/Dockerfile` + `pool-server/Dockerfile` behind Nginx on port 80/443).
