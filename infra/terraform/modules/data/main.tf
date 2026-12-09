variable "name" { type = string }
variable "environment" { type = string }
variable "alert_email" { type = string }
variable "data_subnet_ids" { type = list(string) }
variable "proxy_subnet_ids" { type = list(string) }
variable "db_sg_id" { type = string }
variable "proxy_sg_id" { type = string }
variable "instance_class" { type = string }
variable "engine_version" { type = string }
variable "multi_az" { type = bool }
variable "deletion_protection" { type = bool }
variable "read_replica" { type = bool }

# ---------------- PostgreSQL ----------------

resource "aws_db_subnet_group" "this" {
  name       = var.name
  subnet_ids = var.data_subnet_ids
}

resource "aws_db_instance" "this" {
  identifier     = var.name
  engine         = "postgres"
  engine_version = var.engine_version
  instance_class = var.instance_class

  db_name  = "orbit"
  username = "orbit_admin"
  # RDS creates the password and stores it in Secrets Manager as JSON
  # {"username": "...", "password": "..."}. Terraform never sees it, so it is not in state.
  manage_master_user_password = true

  allocated_storage     = 20
  max_allocated_storage = 100
  storage_type          = "gp3"
  storage_encrypted     = true

  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [var.db_sg_id]
  publicly_accessible    = false
  multi_az               = var.multi_az

  backup_retention_period    = 7
  auto_minor_version_upgrade = true
  copy_tags_to_snapshot      = true
  deletion_protection        = var.deletion_protection
  skip_final_snapshot        = !var.deletion_protection
  final_snapshot_identifier  = var.deletion_protection ? "${var.name}-final" : null

  performance_insights_enabled = false
}

resource "aws_db_instance" "replica" {
  count                  = var.read_replica ? 1 : 0
  identifier             = "${var.name}-replica"
  replicate_source_db    = aws_db_instance.this.identifier
  instance_class         = var.instance_class
  publicly_accessible    = false
  storage_encrypted      = true
  skip_final_snapshot    = true
  vpc_security_group_ids = [var.db_sg_id]
}

# ---------------- RDS Proxy: protects the database from Lambda connection bursts ----------------

data "aws_iam_policy_document" "proxy_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["rds.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "proxy" {
  name_prefix        = "${var.name}-proxy-"
  assume_role_policy = data.aws_iam_policy_document.proxy_assume.json
}

data "aws_iam_policy_document" "proxy_secret" {
  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_db_instance.this.master_user_secret[0].secret_arn]
  }
}

resource "aws_iam_role_policy" "proxy" {
  role   = aws_iam_role.proxy.id
  policy = data.aws_iam_policy_document.proxy_secret.json
}

resource "aws_db_proxy" "this" {
  name                   = var.name
  engine_family          = "POSTGRESQL"
  require_tls            = true
  idle_client_timeout    = 1800
  role_arn               = aws_iam_role.proxy.arn
  vpc_subnet_ids         = var.proxy_subnet_ids
  vpc_security_group_ids = [var.proxy_sg_id]

  auth {
    auth_scheme = "SECRETS"
    iam_auth    = "DISABLED"
    secret_arn  = aws_db_instance.this.master_user_secret[0].secret_arn
  }
}

resource "aws_db_proxy_default_target_group" "this" {
  db_proxy_name = aws_db_proxy.this.name
  connection_pool_config {
    max_connections_percent      = 80
    max_idle_connections_percent = 50
  }
}

resource "aws_db_proxy_target" "this" {
  db_proxy_name          = aws_db_proxy.this.name
  target_group_name      = aws_db_proxy_default_target_group.this.name
  db_instance_identifier = aws_db_instance.this.identifier
}

# ---------------- DynamoDB: live WebSocket connections and subscriptions ----------------
# Shape must match packages/core/src/aws/dynamoStore.ts

resource "aws_dynamodb_table" "ws" {
  name         = "${var.name}-ws"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }
  attribute {
    name = "topic"
    type = "S"
  }
  attribute {
    name = "gsi_sk"
    type = "S"
  }

  global_secondary_index {
    name            = "topic-index"
    projection_type = "ALL"
    key_schema {
      attribute_name = "topic"
      key_type       = "HASH"
    }
    key_schema {
      attribute_name = "gsi_sk"
      key_type       = "RANGE"
    }
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  point_in_time_recovery { enabled = false } # connection rows are throwaway
  server_side_encryption { enabled = true }
}

# ---------------- SNS: low-stock and alarm emails ----------------

resource "aws_sns_topic" "alerts" {
  name              = "${var.name}-alerts"
  kms_master_key_id = "alias/aws/sns"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# ---------------- Admin token: generated here, read at runtime from Secrets Manager ----------------

resource "random_password" "admin_token" {
  length  = 40
  special = false
}

resource "aws_secretsmanager_secret" "admin_token" {
  name                    = "${var.name}/admin-token"
  recovery_window_in_days = var.environment == "prod" ? 7 : 0
}

resource "aws_secretsmanager_secret_version" "admin_token" {
  secret_id     = aws_secretsmanager_secret.admin_token.id
  secret_string = random_password.admin_token.result
}

output "proxy_endpoint" { value = aws_db_proxy.this.endpoint }
output "db_secret_arn" { value = aws_db_instance.this.master_user_secret[0].secret_arn }
output "admin_token_secret_arn" { value = aws_secretsmanager_secret.admin_token.arn }
output "ws_table_arn" { value = aws_dynamodb_table.ws.arn }
output "ws_table_name" { value = aws_dynamodb_table.ws.name }
output "alerts_topic_arn" { value = aws_sns_topic.alerts.arn }
output "db_identifier" { value = aws_db_instance.this.identifier }
output "proxy_name" { value = aws_db_proxy.this.name }
