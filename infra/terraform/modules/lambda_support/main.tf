variable "name" { type = string }
variable "environment" { type = string }
variable "region" { type = string }
variable "ws_table_arn" { type = string }
variable "alerts_topic_arn" { type = string }
variable "db_secret_arn" { type = string }
variable "admin_secret_arn" { type = string }

data "aws_caller_identity" "current" {}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

locals {
  account = data.aws_caller_identity.current.account_id

  # What each kind of access means, as IAM statements.
  grants = {
    db_secret = [{
      sid = "ReadDbSecret", actions = ["secretsmanager:GetSecretValue"], resources = [var.db_secret_arn]
    }]
    admin_secret = [{
      sid = "ReadAdminToken", actions = ["secretsmanager:GetSecretValue"], resources = [var.admin_secret_arn]
    }]
    ws_table = [{
      sid       = "WebSocketTable"
      actions   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem", "dynamodb:Query", "dynamodb:BatchWriteItem"]
      resources = [var.ws_table_arn, "${var.ws_table_arn}/index/topic-index"]
    }]
    sns = [{
      sid = "LowStockEmail", actions = ["sns:Publish"], resources = [var.alerts_topic_arn]
    }]
    # The API id is created by Serverless Framework after Terraform runs, so match any API
    # in this account and region, but only this stage and only the connection routes.
    push = [{
      sid     = "PushToBrowsers"
      actions = ["execute-api:ManageConnections"]
      resources = [
        "arn:aws:execute-api:${var.region}:${local.account}:*/${var.environment}/POST/@connections/*",
        "arn:aws:execute-api:${var.region}:${local.account}:*/${var.environment}/DELETE/@connections/*",
      ]
    }]
  }

  # One role per function, each with only the grants that function's code uses.
  functions = {
    graphql       = ["db_secret", "admin_secret", "ws_table", "sns", "push"] # checkout publishes live updates
    health        = []                                                       # touches nothing
    wsConnect     = ["db_secret", "admin_secret", "ws_table", "push"]
    wsDefault     = ["db_secret", "admin_secret", "ws_table", "push"]
    wsDisconnect  = ["db_secret", "admin_secret", "ws_table", "push"]
    migrate       = ["db_secret"]
    oversellCheck = ["db_secret"]
  }
}

resource "aws_iam_role" "fn" {
  for_each           = local.functions
  name_prefix        = substr("${var.name}-${each.key}-", 0, 38)
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

# Logs and the network interfaces Lambda needs to run inside the VPC. Every function gets this.
resource "aws_iam_role_policy_attachment" "vpc_access" {
  for_each   = local.functions
  role       = aws_iam_role.fn[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}

data "aws_iam_policy_document" "fn" {
  for_each = { for k, v in local.functions : k => v if length(v) > 0 }
  dynamic "statement" {
    for_each = flatten([for g in each.value : local.grants[g]])
    content {
      sid       = statement.value.sid
      actions   = statement.value.actions
      resources = statement.value.resources
    }
  }
}

resource "aws_iam_role_policy" "fn" {
  for_each = data.aws_iam_policy_document.fn
  role     = aws_iam_role.fn[each.key].id
  policy   = each.value.json
}

# CodeDeploy moves traffic between Lambda versions during a canary release.
data "aws_iam_policy_document" "codedeploy_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["codedeploy.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "codedeploy" {
  name_prefix        = "${var.name}-codedeploy-"
  assume_role_policy = data.aws_iam_policy_document.codedeploy_assume.json
}

resource "aws_iam_role_policy_attachment" "codedeploy" {
  role       = aws_iam_role.codedeploy.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSCodeDeployRoleForLambda"
}

# The alarm that makes CodeDeploy roll back. The function name is fixed by Serverless Framework:
# <service>-<stage>-<function>. Phase 6 adds more alarms and the dashboard.
resource "aws_cloudwatch_metric_alarm" "api_errors" {
  alarm_name          = "${var.name}-api-errors"
  alarm_description   = "GraphQL Lambda is returning errors. Triggers canary rollback."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = "orbit-digital-api-${var.environment}-graphql" }
  statistic           = "Sum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 5
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
}

# Slow is as bad as broken for a checkout. If p95 latency climbs during a canary, roll back.
resource "aws_cloudwatch_metric_alarm" "api_latency" {
  alarm_name          = "${var.name}-api-latency-p95"
  alarm_description   = "GraphQL Lambda p95 duration above 2 seconds. Triggers canary rollback."
  namespace           = "AWS/Lambda"
  metric_name         = "Duration"
  dimensions          = { FunctionName = "orbit-digital-api-${var.environment}-graphql" }
  extended_statistic  = "p95"
  period              = 60
  evaluation_periods  = 3
  datapoints_to_alarm = 2
  threshold           = 2000
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
}

output "api_latency_alarm_name" { value = aws_cloudwatch_metric_alarm.api_latency.alarm_name }
output "role_arns" { value = { for k, r in aws_iam_role.fn : k => r.arn } }
output "codedeploy_role_arn" { value = aws_iam_role.codedeploy.arn }
output "api_errors_alarm_name" { value = aws_cloudwatch_metric_alarm.api_errors.alarm_name }
