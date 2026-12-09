locals {
  name = "${var.project}-${var.environment}"
}

data "aws_availability_zones" "available" {
  state = "available"
}

module "network" {
  source             = "./modules/network"
  name               = local.name
  vpc_cidr           = var.vpc_cidr
  azs                = slice(data.aws_availability_zones.available.names, 0, 2)
  single_nat_gateway = var.single_nat_gateway
}

module "data" {
  source              = "./modules/data"
  name                = local.name
  environment         = var.environment
  alert_email         = var.alert_email
  data_subnet_ids     = module.network.data_subnet_ids
  db_sg_id            = module.network.db_sg_id
  proxy_sg_id         = module.network.proxy_sg_id
  proxy_subnet_ids    = module.network.data_subnet_ids
  instance_class      = var.db_instance_class
  engine_version      = var.db_engine_version
  multi_az            = var.db_multi_az
  deletion_protection = var.db_deletion_protection
  read_replica        = var.db_read_replica
}

module "fargate" {
  source             = "./modules/fargate"
  name               = local.name
  region             = var.region
  vpc_id             = module.network.vpc_id
  private_subnet_ids = module.network.app_subnet_ids
  alb_sg_id          = module.network.alb_sg_id
  service_sg_id      = module.network.fargate_sg_id
  cpu                = var.fargate_cpu
  memory             = var.fargate_memory
  min_tasks          = var.fargate_min_tasks
  max_tasks          = var.fargate_max_tasks
  image_tag          = var.container_image_tag
  db_host            = module.data.proxy_endpoint
  db_secret_arn      = module.data.db_secret_arn
  admin_secret_arn   = module.data.admin_token_secret_arn

  sale_scale_up_cron   = var.sale_scale_up_cron
  sale_scale_down_cron = var.sale_scale_down_cron
}

module "lambda_support" {
  source           = "./modules/lambda_support"
  name             = local.name
  environment      = var.environment
  region           = var.region
  ws_table_arn     = module.data.ws_table_arn
  alerts_topic_arn = module.data.alerts_topic_arn
  db_secret_arn    = module.data.db_secret_arn
  admin_secret_arn = module.data.admin_token_secret_arn
}

module "observability" {
  source           = "./modules/observability"
  name             = local.name
  environment      = var.environment
  region           = var.region
  alerts_topic_arn = module.data.alerts_topic_arn
  cluster_name     = module.fargate.cluster_name
  service_name     = module.fargate.service_name
  alb_arn_suffix   = module.fargate.alb_arn_suffix
  tg_arn_suffix    = module.fargate.target_group_arn_suffix
  db_identifier    = module.data.db_identifier
  proxy_name       = module.data.proxy_name
  ws_table_name    = module.data.ws_table_name

  graphql_reserved_concurrency = var.environment == "prod" ? 50 : 10
}

module "web" {
  source              = "./modules/web"
  name                = local.name
  region              = var.region
  domain_name         = var.domain_name
  acm_certificate_arn = var.acm_certificate_arn
  enable_waf          = var.enable_waf
  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }
}

# The contract with Serverless Framework: every non-secret value serverless.yml needs.
module "params" {
  source      = "./modules/params"
  environment = var.environment
  values = merge({ for fn, arn in module.lambda_support.role_arns : "lambda/role-arn/${fn}" => arn }, {
    "lambda/security-group-id"   = module.network.lambda_sg_id
    "network/private-subnet-ids" = join(",", module.network.app_subnet_ids)
    "web/origin"                 = "https://${module.web.site_host}"
    "db/proxy-host"              = module.data.proxy_endpoint
    "db/secret-arn"              = module.data.db_secret_arn
    "admin-token/secret-arn"     = module.data.admin_token_secret_arn
    "reports/url"                = "http://${module.fargate.alb_dns_name}/graphql"
    "alerts/topic-arn"           = module.data.alerts_topic_arn
    "ws/table-name"              = module.data.ws_table_name
    "codedeploy/role-arn"        = module.lambda_support.codedeploy_role_arn
    "alarms/api-errors-name"     = module.lambda_support.api_errors_alarm_name
    "alarms/api-latency-name"    = module.lambda_support.api_latency_alarm_name

    # Read by the deploy pipeline (not by serverless.yml)
    "ecs/cluster-name"      = module.fargate.cluster_name
    "ecs/service-name"      = module.fargate.service_name
    "ecs/security-group-id" = module.network.fargate_sg_id
    "ecr/repository-url"    = module.fargate.ecr_repository_url
    "web/bucket"            = module.web.bucket_name
    "web/distribution-id"   = module.web.distribution_id
  })
}

# Lets GitHub Actions deploy without any stored AWS keys (OIDC).
module "github_oidc" {
  source              = "./modules/github_oidc"
  name                = local.name
  environment         = var.environment
  region              = var.region
  github_repo         = var.github_repo
  create_provider     = var.create_github_oidc_provider
  web_bucket_arn      = module.web.bucket_arn
  ecr_repository_arn  = module.fargate.ecr_repository_arn
  lambda_role_arns    = values(module.lambda_support.role_arns)
  codedeploy_role_arn = module.lambda_support.codedeploy_role_arn
  ecs_pass_role_arns  = module.fargate.role_arns
  ecs_cluster_name    = module.fargate.cluster_name
  admin_secret_arn    = module.data.admin_token_secret_arn
  state_bucket        = var.state_bucket
}
