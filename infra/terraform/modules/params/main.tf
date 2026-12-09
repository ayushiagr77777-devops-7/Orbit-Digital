variable "environment" { type = string }
variable "values" { type = map(string) }

# Non-secret values only. The Serverless Framework reads them as ${ssm:/orbit-digital/<stage>/<key>}.
resource "aws_ssm_parameter" "this" {
  for_each = var.values
  name     = "/orbit-digital/${var.environment}/${each.key}"
  type     = "String"
  value    = each.value
}
