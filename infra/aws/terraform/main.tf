data "aws_vpc" "default" {
  default = true
}

data "aws_ami" "ubuntu_2404" {
  most_recent = true
  owners      = ["099720109477"] # Canonical

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# Least-privilege Security Group:
# - Exposes DATUM TCP (23335) and HTTP/HTTPS (80/443) for dashboard/API reverse proxy
# - NEVER opens Bitcoin Knots JSON-RPC (TCP 8332), which remains loopback-only
resource "aws_security_group" "pool_server" {
  name        = "arc-pool-${var.environment}-sg"
  description = "Arc Mining Pool XBT Blake2b DATUM ingress (RPC 8332 strictly blocked)"
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description = "DATUM Blake2b client gateway TCP ingress"
    from_port   = var.datum_port
    to_port     = var.datum_port
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "HTTPS telemetry & dashboard"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "HTTP redirect / ACME TLS challenge"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  dynamic "ingress" {
    for_each = length(var.ssh_allowed_cidrs) > 0 ? [1] : []
    content {
      description = "Restricted SSH administration"
      from_port   = 22
      to_port     = 22
      protocol    = "tcp"
      cidr_blocks = var.ssh_allowed_cidrs
    }
  }

  egress {
    description = "Outbound P2P, package updates, and SSM"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# IAM role enabling passwordless, portless AWS SSM Session Manager access
resource "aws_iam_role" "pool_server" {
  name = "arc-pool-${var.environment}-ec2-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ec2.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.pool_server.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "pool_server" {
  name = "arc-pool-${var.environment}-instance-profile"
  role = aws_iam_role.pool_server.name
}

resource "aws_instance" "pool_server" {
  ami                    = data.aws_ami.ubuntu_2404.id
  instance_type          = var.instance_type
  key_name               = var.key_name
  vpc_security_group_ids = [aws_security_group.pool_server.id]
  iam_instance_profile   = aws_iam_instance_profile.pool_server.name

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required" # Enforce IMDSv2
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 40
    encrypted   = true
  }

  ebs_block_device {
    device_name = "/dev/xvdf"
    volume_type = "gp3"
    volume_size = var.data_volume_gb
    iops        = 3000
    throughput  = 125
    encrypted   = true
  }

  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    repo_url   = var.repo_url
    datum_port = var.datum_port
  })

  tags = {
    Name = "arc-pool-${var.environment}"
  }
}

resource "aws_eip" "pool_server" {
  domain   = "vpc"
  instance = aws_instance.pool_server.id

  tags = {
    Name = "arc-pool-${var.environment}-eip"
  }
}

# =============================================================================
# Optional AWS Static Web Hosting (S3 + CloudFront OAC)
# Enable when transferring web/public/ off Vercel onto AWS.
# =============================================================================
resource "aws_s3_bucket" "web_dashboard" {
  count         = var.enable_static_web_cdn ? 1 : 0
  bucket_prefix = "arc-pool-web-${var.environment}-"
}

resource "aws_s3_bucket_public_access_block" "web_dashboard" {
  count                   = var.enable_static_web_cdn ? 1 : 0
  bucket                  = aws_s3_bucket.web_dashboard[0].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_cloudfront_origin_access_control" "web_dashboard" {
  count                             = var.enable_static_web_cdn ? 1 : 0
  name                              = "arc-pool-web-${var.environment}-oac"
  description                       = "OAC for Arc Mining Pool static dashboard"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "web_dashboard" {
  count               = var.enable_static_web_cdn ? 1 : 0
  enabled             = true
  default_root_object = "index.html"
  comment             = "Arc Mining Pool Dashboard (${var.environment})"

  origin {
    domain_name              = aws_s3_bucket.web_dashboard[0].bucket_regional_domain_name
    origin_id                = "s3-web-dashboard"
    origin_access_control_id = aws_cloudfront_origin_access_control.web_dashboard[0].id
  }

  default_cache_behavior {
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    target_origin_id       = "s3-web-dashboard"
    viewer_protocol_policy = "redirect-to-https"
    compress               = true

    forwarded_values {
      query_string = false
      cookies {
        forward = "none"
      }
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

resource "aws_s3_bucket_policy" "web_dashboard" {
  count  = var.enable_static_web_cdn ? 1 : 0
  bucket = aws_s3_bucket.web_dashboard[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AllowCloudFrontOACRead"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${aws_s3_bucket.web_dashboard[0].arn}/*"
        Condition = {
          StringEquals = {
            "AWS:SourceArn" = aws_cloudfront_distribution.web_dashboard[0].arn
          }
        }
      }
    ]
  })
}
