#!/usr/bin/env bash
# Fetches the admin token (masked in the logs) and runs the smoke tests against this stage.
#   usage: scripts/ci/smoke.sh <api-base-url> [website-url]
set -euo pipefail
ADMIN_TOKEN=$(aws secretsmanager get-secret-value --secret-id "$ADMIN_TOKEN_SECRET_ARN" \
  --query SecretString --output text)
# Tell GitHub never to print this value, even if a later command echoes it.
echo "::add-mask::${ADMIN_TOKEN}"
export ADMIN_TOKEN
scripts/smoke-deployed.sh "$@"
