# Hosting & Cloud Portability Architecture (Vercel dashboard + Lightsail pool)

**Primary pool host:** AWS Lightsail. See [`docs/WEEKEND_LAUNCH.md`](../docs/WEEKEND_LAUNCH.md) and [`docs/LIGHTSAIL.md`](../docs/LIGHTSAIL.md). The Terraform below is a secondary EC2 sketch, not the weekend launch path.

Arc Mining Pool separates **stateless web presentation** from **stateful consensus & TCP DATUM mining infrastructure** so you can prototype rapidly on **Vercel** today and transfer cleanly onto **AWS** as the long-term foundational cloud provider with zero application rewrites.

## Component Placement Matrix

| Component | Protocol / State | Rapid Prototyping (Vercel) | Long-Term Foundation (AWS) |
| :--- | :--- | :--- | :--- |
| **Web Dashboard (`public/`)** | Static HTML/CSS/JS | **Vercel Static Hosting** (`vercel.json`) | **AWS Amplify** (`amplify.yml`), **S3 + CloudFront** (`infra/aws/terraform`), or **ECS / App Runner** (`web/Dockerfile`) |
| **Dashboard API Proxy (`/api/stats`)** | Stateless HTTPS BFF | **Vercel Serverless Function** (`api/stats.js`) | **Nginx / CloudFront Origin / ALB** pointing to `db_logger.py` |
| **Pool Telemetry API (`pool-server/db_logger.py`)** | HTTP + SQLite WAL (upgradeable to RDS Postgres) | Hosted on AWS EC2 / VPS (proxied via `POOL_API_URL`) | **AWS EC2** (co-located with pool) or **AWS ECS Fargate + EFS/RDS** (`pool-server/Dockerfile`) |
| **Blake2b DATUM Pool (`ratum-prime`)** | Persistent TCP `23335` | *Not supported on serverless* → runs on AWS Lightsail / EC2 / VPS | **AWS Lightsail** (primary) or EC2 (Security Group allows TCP `23335` only) |
| **XBT Knots 29.4.3+ Blake2b Node** | P2P + Loopback JSON-RPC `127.0.0.1:8332` | *Not supported on serverless* → runs on AWS EC2 / VPS | **AWS EC2 + Encrypted gp3 EBS Volume** (RPC strictly loopback-only) |

---

## Path A — Rapid Prototyping on Vercel (5 Minutes)

1. Import `johanf11/Arc_Mining_MVP` into Vercel (uses root [`vercel.json`](../vercel.json)).
2. Leave `POOL_API_URL` blank initially to preview the dashboard immediately in `PROTOTYPE MODE` (`api/stats.js` serves XBT Blake2b-256 + 25,920-block maturity sample data).
3. Once your AWS pool backend is live, set `POOL_API_URL=https://api.pool.yourdomain.com` in Vercel Environment Variables and redeploy — the dashboard switches automatically to `LIVE AWS POOL`.

---

## Path B — Foundational Deployment on AWS (Terraform + Docker)

### 1. Provision AWS Pool Node (+ Optional S3/CloudFront Frontend)

```bash
cd infra/aws/terraform
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars (region, instance_type, optional ssh_allowed_cidrs, enable_static_web_cdn)

terraform init
terraform plan
terraform apply
```

Security posture enforced by Terraform:
- **TCP `23335`**: Open for downstream DATUM `ratum-gateway` clients.
- **TCP `8332` (Knots JSON-RPC)**: **Never exposed** in any AWS Security Group (bound strictly to `127.0.0.1`).
- **SSH (`22`)**: Closed by default; manage instances via **AWS Systems Manager Session Manager (SSM)** using the attached IAM instance profile (`AmazonSSMManagedInstanceCore`), or explicitly restrict `ssh_allowed_cidrs`.
- **Storage**: Dedicated encrypted `gp3` EBS volume for XBT Knots 29.4.3+ Blake2b chainstate and SQLite pool metrics.

### 2. Transfer Frontend from Vercel → AWS (Zero Code Changes)

Choose any of three drop-in AWS targets for `public/`:
1. **AWS Amplify**: Connect the GitHub repo directly — Amplify picks up root [`amplify.yml`](../amplify.yml) and configure a rewrite rule `/api/<*>` → `https://<aws-pool-api>/api/<*>`.
2. **AWS S3 + CloudFront**: Set `enable_static_web_cdn = true` in `terraform.tfvars` and sync `aws s3 sync public/ s3://<bucket>/ --delete`.
3. **AWS EC2 / ECS Containers**: Run `docker compose -f infra/aws/docker-compose.aws.yml up -d --build` (serves `web/Dockerfile` + `pool-server/Dockerfile` behind Nginx on port 80/443).
