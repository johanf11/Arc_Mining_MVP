output "pool_public_ip" {
  description = "Static Elastic IP of the AWS Arc Mining Pool server"
  value       = aws_eip.pool_server.public_ip
}

output "datum_endpoint" {
  description = "Public DATUM TCP endpoint for client ratum-gateway instances"
  value       = "${aws_eip.pool_server.public_ip}:${var.datum_port}"
}

output "ssm_connect_command" {
  description = "Connect to the pool node securely without open SSH ports via AWS SSM"
  value       = "aws ssm start-session --target ${aws_instance.pool_server.id} --region ${var.aws_region}"
}

output "web_s3_bucket" {
  description = "S3 bucket name for static web/public dashboard (when enable_static_web_cdn = true)"
  value       = var.enable_static_web_cdn ? aws_s3_bucket.web_dashboard[0].bucket : null
}

output "web_cloudfront_url" {
  description = "CloudFront HTTPS URL for AWS-hosted web dashboard (when enable_static_web_cdn = true)"
  value       = var.enable_static_web_cdn ? "https://${aws_cloudfront_distribution.web_dashboard[0].domain_name}" : null
}
