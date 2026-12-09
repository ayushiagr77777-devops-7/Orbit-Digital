output "ecr_repository_url" {
  description = "Where the pipeline pushes the reports service image."
  value       = module.fargate.ecr_repository_url
}

output "ecs_cluster_name" { value = module.fargate.cluster_name }
output "ecs_service_name" { value = module.fargate.service_name }
output "web_bucket" { value = module.web.bucket_name }
output "cloudfront_distribution_id" { value = module.web.distribution_id }
output "cloudfront_domain" { value = module.web.cloudfront_domain }
output "db_proxy_endpoint" { value = module.data.proxy_endpoint }
output "reports_internal_url" { value = "http://${module.fargate.alb_dns_name}/graphql" }
output "admin_token_secret_arn" { value = module.data.admin_token_secret_arn }
output "github_deploy_role_arn" { value = module.github_oidc.deploy_role_arn }
output "dashboard_url" { value = module.observability.dashboard_url }
output "github_terraform_role_arn" { value = module.github_oidc.terraform_apply_role_arn }
output "github_plan_role_arn" { value = module.github_oidc.terraform_plan_role_arn }
