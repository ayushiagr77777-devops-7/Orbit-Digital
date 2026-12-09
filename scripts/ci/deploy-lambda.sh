#!/usr/bin/env bash
# Deploys the Lambda stack. Remembers which version the "live" alias pointed at, so the
# failure step can point it back (the manual equivalent of the CodeDeploy rollback).
set -euo pipefail
FN="orbit-digital-api-${STAGE}-graphql"
PREVIOUS=$(aws lambda get-alias --function-name "$FN" --name live --query 'FunctionVersion' --output text 2>/dev/null || true)
echo "PREVIOUS_LAMBDA_VERSION=${PREVIOUS}" >> "$GITHUB_ENV"
echo "Live alias before deploy: ${PREVIOUS:-none (first deploy)}"

# CloudFormation waits for CodeDeploy to finish shifting traffic. If an alarm fires during
# the canary, CodeDeploy moves traffic back and this command fails.
cd apps/lambda-api
npx serverless deploy --stage "$STAGE" --region "$AWS_REGION"
