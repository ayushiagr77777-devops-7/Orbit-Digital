#!/usr/bin/env bash
# Runs database migrations through the "migrate" Lambda, which sits inside the VPC.
# GitHub runners cannot reach the private database, so they ask the function to do it.
#
#   scripts/ci/migrate.sh          update the function's code to this commit, then run it
#   scripts/ci/migrate.sh run      only run it (used after the very first stack deploy)
#
# Migrations run BEFORE the new API code goes live. They must only add things (expand and
# contract), so the version still serving traffic keeps working.
set -euo pipefail
FN="orbit-digital-api-${STAGE}-migrate"

if [ "${1:-}" != "run" ]; then
  if ! aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
    echo "First deployment: the migrate function does not exist yet. It will run after the stack is created."
    echo "MIGRATE_AFTER_DEPLOY=1" >> "$GITHUB_ENV"
    exit 0
  fi
  # Update only this one function's code. Quick, and it does not touch the live API.
  (cd apps/lambda-api && npx serverless deploy function --function migrate --stage "$STAGE" --region "$AWS_REGION")
fi

# --cli-read-timeout: wait up to 310 seconds for the answer (the function may take 300).
ERROR=$(aws lambda invoke --function-name "$FN" --cli-read-timeout 310 --payload '{}' \
  --cli-binary-format raw-in-base64-out /tmp/migrate-result.json --query 'FunctionError' --output text)
cat /tmp/migrate-result.json; echo
if [ "$ERROR" != "None" ]; then
  echo "Migration failed. Logs: CloudWatch log group /aws/lambda/${FN}"
  exit 1
fi
echo "Migrations finished"
