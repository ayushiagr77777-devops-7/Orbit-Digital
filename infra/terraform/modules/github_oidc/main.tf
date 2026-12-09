variable "name" { type = string }
variable "environment" { type = string }
variable "region" { type = string }
variable "github_repo" { type = string }
variable "create_provider" { type = bool }
variable "web_bucket_arn" { type = string }
variable "ecr_repository_arn" { type = string }
variable "lambda_role_arns" { type = list(string) }
variable "codedeploy_role_arn" { type = string }
variable "ecs_pass_role_arns" { type = list(string) }
variable "ecs_cluster_name" { type = string }
variable "admin_secret_arn" { type = string }
variable "state_bucket" {
  description = "Name of the Terraform state bucket, so the plan and apply roles can use it."
  type        = string
}

data "aws_caller_identity" "current" {}

locals {
  account = data.aws_caller_identity.current.account_id
  stage   = var.environment
  service = "orbit-digital-api-${var.environment}"
}

resource "aws_iam_openid_connect_provider" "github" {
  count          = var.create_provider ? 1 : 0
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

locals {
  provider_arn = var.create_provider ? aws_iam_openid_connect_provider.github[0].arn : "arn:aws:iam::${local.account}:oidc-provider/token.actions.githubusercontent.com"
}

# Trust: only this repository, and only jobs that run in the matching GitHub Environment
# (the "prod" environment can require a human approval). Branch pushes and forks cannot assume it.
data "aws_iam_policy_document" "trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repo}:environment:${var.environment}"]
    }
  }
}

resource "aws_iam_role" "deploy" {
  name                 = "${var.name}-github-deploy"
  assume_role_policy   = data.aws_iam_policy_document.trust.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "deploy" {
  # Read the non-secret settings Terraform published, and the admin token for smoke tests.
  statement {
    sid       = "ReadSettings"
    actions   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"]
    resources = ["arn:aws:ssm:${var.region}:${local.account}:parameter/orbit-digital/${var.environment}/*"]
  }

  statement {
    sid       = "ReadAdminTokenForSmokeTests"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [var.admin_secret_arn]
  }

  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }
  statement {
    sid = "PushImage"
    actions = [
      "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload",
      "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart", "ecr:DescribeImages",
    ]
    resources = [var.ecr_repository_arn]
  }

  statement {
    sid = "EcsDeploy"
    actions = [
      "ecs:DescribeServices", "ecs:UpdateService", "ecs:DescribeTaskDefinition",
      "ecs:RegisterTaskDefinition",
    ]
    resources = ["*"] # task definition actions do not support resource scoping
  }
  statement {
    sid       = "PassEcsRoles"
    actions   = ["iam:PassRole"]
    resources = var.ecs_pass_role_arns
  }

  statement {
    sid = "Frontend"
    actions = [
      "s3:PutObject", "s3:GetObject", "s3:ListBucket", "s3:DeleteObject",
    ]
    resources = [var.web_bucket_arn, "${var.web_bucket_arn}/*"]
  }
  statement {
    sid       = "Invalidate"
    actions   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]
    resources = ["arn:aws:cloudfront::${local.account}:distribution/*"]
  }

  # Serverless Framework deploys through CloudFormation. Scoped to this stack and this
  # service's resources where AWS allows it.
  statement {
    sid     = "StackOwn"
    actions = ["cloudformation:*"]
    resources = [
      "arn:aws:cloudformation:${var.region}:${local.account}:stack/${local.service}/*",
    ]
  }
  statement {
    sid       = "StackRead"
    actions   = ["cloudformation:ValidateTemplate", "cloudformation:DescribeStacks", "cloudformation:ListStacks"]
    resources = ["*"]
  }
  statement {
    sid       = "ServerlessBucket"
    actions   = ["s3:*"]
    resources = ["arn:aws:s3:::${local.service}-*", "arn:aws:s3:::${local.service}-*/*", "arn:aws:s3:::serverless-framework-deployments-*", "arn:aws:s3:::serverless-framework-deployments-*/*"]
  }
  statement {
    sid       = "Functions"
    actions   = ["lambda:*"]
    resources = ["arn:aws:lambda:${var.region}:${local.account}:function:${local.service}-*"]
  }
  statement {
    sid       = "ApiGateway"
    actions   = ["apigateway:*"]
    resources = ["arn:aws:apigateway:${var.region}::/apis", "arn:aws:apigateway:${var.region}::/apis/*", "arn:aws:apigateway:${var.region}::/tags/*"]
  }
  statement {
    sid       = "LogGroups"
    actions   = ["logs:*"]
    resources = ["arn:aws:logs:${var.region}:${local.account}:log-group:/aws/lambda/${local.service}-*", "arn:aws:logs:${var.region}:${local.account}:log-group:/aws/lambda/${local.service}-*:*", "arn:aws:logs:${var.region}:${local.account}:log-group:/aws/websocket/${local.service}*", "arn:aws:logs:${var.region}:${local.account}:log-group:/aws/http-api/${local.service}*"]
  }
  statement {
    sid       = "LogGroupsList"
    actions   = ["logs:DescribeLogGroups"]
    resources = ["*"]
  }
  statement {
    sid       = "CanaryDeploy"
    actions   = ["codedeploy:*"]
    resources = ["*"]
  }
  statement {
    sid       = "PassLambdaRoles"
    actions   = ["iam:PassRole"]
    resources = concat(var.lambda_role_arns, [var.codedeploy_role_arn])
  }
}

resource "aws_iam_role_policy" "deploy" {
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}

output "deploy_role_arn" { value = aws_iam_role.deploy.arn }

# ---------------- Terraform roles ----------------
# "apply" runs inside the GitHub Environment (prod needs a reviewer's approval). It changes
# infrastructure, so it is broad: PowerUserAccess (everything except account and IAM admin)
# plus IAM limited to roles and policies whose names start with the project prefix.
data "aws_iam_policy_document" "terraform_trust_apply" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repo}:environment:${var.environment}"]
    }
  }
}

resource "aws_iam_role" "terraform_apply" {
  name               = "${var.name}-github-terraform"
  assume_role_policy = data.aws_iam_policy_document.terraform_trust_apply.json
}

resource "aws_iam_role_policy_attachment" "terraform_apply_power" {
  role       = aws_iam_role.terraform_apply.name
  policy_arn = "arn:aws:iam::aws:policy/PowerUserAccess"
}

data "aws_iam_policy_document" "terraform_apply_iam" {
  statement {
    sid     = "ProjectIamOnly"
    actions = ["iam:*"]
    resources = [
      "arn:aws:iam::${local.account}:role/orbit-digital-*",
      "arn:aws:iam::${local.account}:policy/orbit-digital-*",
      "arn:aws:iam::${local.account}:oidc-provider/token.actions.githubusercontent.com",
    ]
  }
  statement {
    sid       = "ServiceLinkedRoles"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["arn:aws:iam::${local.account}:role/aws-service-role/*"]
  }
}

resource "aws_iam_role_policy" "terraform_apply_iam" {
  role   = aws_iam_role.terraform_apply.id
  policy = data.aws_iam_policy_document.terraform_apply_iam.json
}

# "plan" runs on pull requests from this repository (never from forks: GitHub does not give
# fork pull requests an identity token). It can read everything but change nothing.
data "aws_iam_policy_document" "terraform_trust_plan" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repo}:pull_request"]
    }
  }
}

resource "aws_iam_role" "terraform_plan" {
  name               = "${var.name}-github-plan"
  assume_role_policy = data.aws_iam_policy_document.terraform_trust_plan.json
}

resource "aws_iam_role_policy_attachment" "terraform_plan_read" {
  role       = aws_iam_role.terraform_plan.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

data "aws_iam_policy_document" "terraform_plan_extra" {
  # Refreshing the generated admin token secret reads its value.
  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [var.admin_secret_arn]
  }
  statement {
    actions   = ["s3:GetObject", "s3:ListBucket"]
    resources = ["arn:aws:s3:::${var.state_bucket}", "arn:aws:s3:::${var.state_bucket}/*"]
  }
}

resource "aws_iam_role_policy" "terraform_plan_extra" {
  role   = aws_iam_role.terraform_plan.id
  policy = data.aws_iam_policy_document.terraform_plan_extra.json
}

output "terraform_apply_role_arn" { value = aws_iam_role.terraform_apply.arn }
output "terraform_plan_role_arn" { value = aws_iam_role.terraform_plan.arn }
