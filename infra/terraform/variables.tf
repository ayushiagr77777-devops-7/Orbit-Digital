variable "project" {
  type    = string
  default = "orbit-digital"
}

variable "environment" {
  description = "dev or prod. Also used as the Serverless stage name."
  type        = string
  default     = "prod"
  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment must be dev or prod."
  }
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "alert_email" {
  description = "Where low-stock and alarm emails go. Must confirm the SNS subscription by clicking the link."
  type        = string
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "single_nat_gateway" {
  description = "true = one NAT gateway (cheap, one point of failure). false = one per zone."
  type        = bool
  default     = true
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_engine_version" {
  description = "PostgreSQL major version. AWS picks the newest minor release."
  type        = string
  default     = "17"
}

variable "db_multi_az" {
  type    = bool
  default = false
}

variable "db_deletion_protection" {
  type    = bool
  default = false
}

variable "db_read_replica" {
  description = "Create one read replica. Off by default because it doubles the database cost."
  type        = bool
  default     = false
}

variable "fargate_cpu" {
  type    = number
  default = 256
}

variable "fargate_memory" {
  type    = number
  default = 512
}

variable "fargate_min_tasks" {
  type    = number
  default = 1
}

variable "fargate_max_tasks" {
  type    = number
  default = 4
}

variable "container_image_tag" {
  description = "Image tag the reports service starts with. The pipeline replaces it on every deploy."
  type        = string
  default     = "bootstrap"
}

variable "github_repo" {
  description = "GitHub repository allowed to deploy, as owner/name."
  type        = string
}

variable "create_github_oidc_provider" {
  description = "An AWS account can have only one GitHub OIDC provider. Set false if it already exists (for example when dev and prod share an account)."
  type        = bool
  default     = true
}

variable "sale_scale_up_cron" {
  description = "Optional. When to raise the Fargate minimum before a sale (UTC cron, for example cron(30 5 * * ? *))."
  type        = string
  default     = null
}

variable "sale_scale_down_cron" {
  type    = string
  default = null
}

variable "domain_name" {
  description = "Optional custom domain for the shop. Leave null to use the CloudFront address."
  type        = string
  default     = null
}

variable "acm_certificate_arn" {
  description = "Optional ACM certificate ARN in us-east-1 for domain_name."
  type        = string
  default     = null
}

variable "enable_waf" {
  description = "Turn on AWS WAF with a per-IP rate limit in front of CloudFront (costs extra)."
  type        = bool
  default     = false
}

variable "state_bucket" {
  description = "Name of the Terraform state bucket (the same one in the backend settings)."
  type        = string
}
