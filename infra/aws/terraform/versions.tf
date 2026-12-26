terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "ArcMiningMVP"
      Environment = var.environment
      ManagedBy   = "Terraform"
      Network     = "XBT-Blake2b"
    }
  }
}
