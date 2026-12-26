variable "aws_region" {
  description = "AWS region for the foundational Arc Mining Pool infrastructure"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment label (dev, staging, prod)"
  type        = string
  default     = "prod"
}

variable "instance_type" {
  description = "EC2 instance type for Bitcoin Knots 29.4.3+ Blake2b + ratum-pool + db_logger"
  type        = string
  default     = "m6i.large"
}

variable "data_volume_gb" {
  description = "Encrypted gp3 EBS volume size (GB) for XBT blockchain data and SQLite metrics"
  type        = number
  default     = 250
}

variable "datum_port" {
  description = "Public TCP port for downstream Blake2b DATUM gateways"
  type        = number
  default     = 23335
}

variable "ssh_allowed_cidrs" {
  description = "Optional CIDR blocks permitted for SSH (22/tcp). Leave empty to use AWS SSM Session Manager exclusively."
  type        = list(string)
  default     = []
}

variable "key_name" {
  description = "Optional EC2 SSH key pair name (not required when using AWS SSM)"
  type        = string
  default     = null
}

variable "repo_url" {
  description = "Git repository URL cloned during EC2 cloud-init bootstrap"
  type        = string
  default     = "https://github.com/johanf11/Arc_Mining_MVP.git"
}

variable "enable_static_web_cdn" {
  description = "Provision an AWS S3 bucket + CloudFront distribution (OAC) to host web/public directly on AWS instead of Vercel"
  type        = bool
  default     = false
}
