variable "name" { type = string }
variable "environment" { type = string }
variable "region" { type = string }
variable "alerts_topic_arn" { type = string }
variable "cluster_name" { type = string }
variable "service_name" { type = string }
variable "alb_arn_suffix" { type = string }
variable "tg_arn_suffix" { type = string }
variable "db_identifier" { type = string }
variable "proxy_name" { type = string }
variable "ws_table_name" { type = string }
variable "graphql_reserved_concurrency" {
  description = "Must match reservedConcurrency for graphql in serverless.yml (prod 50, dev 10)."
  type        = number
}

locals {
  fn = "orbit-digital-api-${var.environment}-graphql"

  # name => settings. One small table instead of a dozen copy-pasted resources.
  alarms = {
    lambda-concurrency-near-limit = {
      desc      = "GraphQL Lambda is above 80 percent of its reserved concurrency. Next stop is throttling."
      ns        = "AWS/Lambda", metric = "ConcurrentExecutions", stat = "Maximum", dims = { FunctionName = local.fn }
      threshold = floor(var.graphql_reserved_concurrency * 0.8), periods = 2, op = "GreaterThanOrEqualToThreshold"
    }
    ws-connect-errors = {
      desc      = "WebSocket connect function is failing. Shoppers lose live updates."
      ns        = "AWS/Lambda", metric = "Errors", stat = "Sum", dims = { FunctionName = "orbit-digital-api-${var.environment}-wsConnect" }
      threshold = 5, periods = 2, op = "GreaterThanOrEqualToThreshold"
    }
    ws-default-errors = {
      desc      = "WebSocket message function is failing. Subscriptions may not start."
      ns        = "AWS/Lambda", metric = "Errors", stat = "Sum", dims = { FunctionName = "orbit-digital-api-${var.environment}-wsDefault" }
      threshold = 5, periods = 2, op = "GreaterThanOrEqualToThreshold"
    }
    ws-disconnect-errors = {
      desc      = "WebSocket disconnect function is failing. Stale connections will pile up until TTL."
      ns        = "AWS/Lambda", metric = "Errors", stat = "Sum", dims = { FunctionName = "orbit-digital-api-${var.environment}-wsDisconnect" }
      threshold = 5, periods = 2, op = "GreaterThanOrEqualToThreshold"
    }
    alb-response-time-high = {
      desc      = "Reports service p95 response time above 2 seconds."
      ns        = "AWS/ApplicationELB", metric = "TargetResponseTime", stat = "p95"
      dims      = { LoadBalancer = var.alb_arn_suffix }
      threshold = 2, periods = 3, op = "GreaterThanThreshold"
    }
    db-memory-low = {
      desc      = "Database has under 100 MB of free memory."
      ns        = "AWS/RDS", metric = "FreeableMemory", stat = "Minimum"
      dims      = { DBInstanceIdentifier = var.db_identifier }
      threshold = 104857600, periods = 5, op = "LessThanThreshold"
    }
    proxy-client-connections-high = {
      desc      = "Many clients are connected to RDS Proxy. Lambda concurrency may be running away."
      ns        = "AWS/RDS", metric = "ClientConnections", stat = "Maximum"
      dims      = { ProxyName = var.proxy_name }
      threshold = 400, periods = 3, op = "GreaterThanThreshold"
    }
    oversold-units = {
      desc      = "CRITICAL: units were sold that were not in stock. The zero-overselling guarantee is broken."
      ns        = "OrbitDigital", metric = "OversoldUnits", stat = "Maximum", dims = {}
      threshold = 0, periods = 1, op = "GreaterThanThreshold"
    }
    checkout-rejections-high = {
      desc      = "Over 500 rejected checkouts a minute. Expected when doorbusters sell out, worrying otherwise."
      ns        = "OrbitDigital", metric = "CheckoutRejections", stat = "Sum", dims = {}
      threshold = 500, periods = 3, op = "GreaterThanThreshold"
    }
    checkout-latency-p95 = {
      desc      = "The checkout operation p95 is above 1.5 seconds."
      ns        = "OrbitDigital", metric = "OperationDuration", stat = "p95", dims = { Operation = "Checkout" }
      threshold = 1500, periods = 3, op = "GreaterThanThreshold"
    }
    lambda-throttles = {
      desc      = "Lambda is rejecting calls because the concurrency limit is reached."
      ns        = "AWS/Lambda", metric = "Throttles", stat = "Sum", dims = { FunctionName = local.fn }
      threshold = 1, periods = 1, op = "GreaterThanOrEqualToThreshold"
    }
    alb-5xx = {
      desc      = "The reports service is returning server errors."
      ns        = "AWS/ApplicationELB", metric = "HTTPCode_Target_5XX_Count", stat = "Sum"
      dims      = { LoadBalancer = var.alb_arn_suffix }
      threshold = 5, periods = 2, op = "GreaterThanOrEqualToThreshold"
    }
    unhealthy-tasks = {
      desc      = "At least one reports task is failing its health check."
      ns        = "AWS/ApplicationELB", metric = "UnHealthyHostCount", stat = "Maximum"
      dims      = { LoadBalancer = var.alb_arn_suffix, TargetGroup = var.tg_arn_suffix }
      threshold = 1, periods = 3, op = "GreaterThanOrEqualToThreshold"
    }
    ecs-cpu-high = {
      desc      = "Reports tasks are above 85 percent CPU. Autoscaling may be at its maximum."
      ns        = "AWS/ECS", metric = "CPUUtilization", stat = "Average"
      dims      = { ClusterName = var.cluster_name, ServiceName = var.service_name }
      threshold = 85, periods = 5, op = "GreaterThanThreshold"
    }
    ecs-memory-high = {
      desc      = "Reports tasks are above 85 percent memory."
      ns        = "AWS/ECS", metric = "MemoryUtilization", stat = "Average"
      dims      = { ClusterName = var.cluster_name, ServiceName = var.service_name }
      threshold = 85, periods = 5, op = "GreaterThanThreshold"
    }
    db-cpu-high = {
      desc      = "Database CPU above 80 percent for 10 minutes."
      ns        = "AWS/RDS", metric = "CPUUtilization", stat = "Average"
      dims      = { DBInstanceIdentifier = var.db_identifier }
      threshold = 80, periods = 10, op = "GreaterThanThreshold"
    }
    db-storage-low = {
      desc      = "Database has under 3 GB of free disk."
      ns        = "AWS/RDS", metric = "FreeStorageSpace", stat = "Minimum"
      dims      = { DBInstanceIdentifier = var.db_identifier }
      threshold = 3221225472, periods = 1, op = "LessThanThreshold"
    }
    db-connections-high = {
      desc      = "Database connections are high. RDS Proxy should keep this low, so something is wrong."
      ns        = "AWS/RDS", metric = "DatabaseConnections", stat = "Maximum"
      dims      = { DBInstanceIdentifier = var.db_identifier }
      threshold = 60, periods = 3, op = "GreaterThanThreshold"
    }
    dynamodb-throttles = {
      desc      = "The live-updates table is throttling requests."
      ns        = "AWS/DynamoDB", metric = "ThrottledRequests", stat = "Sum"
      dims      = { TableName = var.ws_table_name }
      threshold = 1, periods = 2, op = "GreaterThanOrEqualToThreshold"
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "this" {
  for_each          = local.alarms
  alarm_name        = "${var.name}-${each.key}"
  alarm_description = each.value.desc
  namespace         = each.value.ns
  metric_name       = each.value.metric
  # p95-style statistics go in a different field from Sum, Average and so on.
  statistic           = startswith(each.value.stat, "p") ? null : each.value.stat
  extended_statistic  = startswith(each.value.stat, "p") ? each.value.stat : null
  dimensions          = each.value.dims
  period              = 60
  evaluation_periods  = each.value.periods
  threshold           = each.value.threshold
  comparison_operator = each.value.op
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alerts_topic_arn]
  ok_actions          = [var.alerts_topic_arn]
}

# Business metrics emitted by the application (CloudWatch Embedded Metric Format, namespace OrbitDigital).
locals {
  widgets = [
    {
      title   = "Oversold units (must stay 0)"
      metrics = [["OrbitDigital", "OversoldUnits", { stat = "Maximum" }]]
    },
    {
      title   = "Checkout latency p95 (ms)"
      metrics = [["OrbitDigital", "OperationDuration", "Operation", "Checkout", { stat = "p95" }]]
    },
    {
      title = "Orders per minute (confirmed) and rejected checkouts"
      metrics = [["OrbitDigital", "CheckoutConfirmed", { stat = "Sum", label = "Confirmed" }],
      ["OrbitDigital", "CheckoutRejections", { stat = "Sum", label = "Rejected" }]]
    },
    {
      title = "GraphQL Lambda: invocations, errors, throttles"
      metrics = [["AWS/Lambda", "Invocations", "FunctionName", local.fn, { stat = "Sum" }],
        ["AWS/Lambda", "Errors", "FunctionName", local.fn, { stat = "Sum" }],
      ["AWS/Lambda", "Throttles", "FunctionName", local.fn, { stat = "Sum" }]]
    },
    {
      title = "GraphQL Lambda: duration p50 and p95 (ms)"
      metrics = [["AWS/Lambda", "Duration", "FunctionName", local.fn, { stat = "p50" }],
      ["AWS/Lambda", "Duration", "FunctionName", local.fn, { stat = "p95" }]]
    },
    {
      title   = "Live updates delivered to browsers"
      metrics = [["OrbitDigital", "WsFanoutDelivered", { stat = "Sum" }]]
    },
    {
      title = "Reports service: CPU and memory (%)"
      metrics = [["AWS/ECS", "CPUUtilization", "ClusterName", var.cluster_name, "ServiceName", var.service_name],
      ["AWS/ECS", "MemoryUtilization", "ClusterName", var.cluster_name, "ServiceName", var.service_name]]
    },
    {
      title = "Reports load balancer: requests and 5xx"
      metrics = [["AWS/ApplicationELB", "RequestCount", "LoadBalancer", var.alb_arn_suffix, { stat = "Sum" }],
      ["AWS/ApplicationELB", "HTTPCode_Target_5XX_Count", "LoadBalancer", var.alb_arn_suffix, { stat = "Sum" }]]
    },
    {
      title = "Database: CPU (%) and connections"
      metrics = [["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", var.db_identifier],
      ["AWS/RDS", "DatabaseConnections", "DBInstanceIdentifier", var.db_identifier]]
    },
    {
      title   = "DynamoDB: throttled requests"
      metrics = [["AWS/DynamoDB", "ThrottledRequests", "TableName", var.ws_table_name, { stat = "Sum" }]]
    },
  ]
}

resource "aws_cloudwatch_dashboard" "this" {
  dashboard_name = var.name
  dashboard_body = jsonencode({
    widgets = concat([{
      type   = "text"
      x      = 0
      y      = 0
      width  = 24
      height = 2
      properties = {
        markdown = "# Orbit Digital Black Friday war room (${var.environment})\nOrders, live updates, latency and the zero-oversell check. Alarms email the alerts topic."
      }
      }], [
      for i, w in local.widgets : {
        type   = "metric"
        x      = (i % 2) * 12
        y      = 2 + floor(i / 2) * 6
        width  = 12
        height = 6
        properties = {
          title   = w.title
          region  = var.region
          view    = "timeSeries"
          period  = 60
          metrics = w.metrics
        }
      }
    ])
  })
}

output "dashboard_url" {
  value = "https://${var.region}.console.aws.amazon.com/cloudwatch/home?region=${var.region}#dashboards:name=${var.name}"
}
