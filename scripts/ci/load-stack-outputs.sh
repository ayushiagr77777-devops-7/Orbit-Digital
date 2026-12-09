#!/usr/bin/env bash
# Reads the two API addresses that Serverless Framework created.
set -euo pipefail
STACK="orbit-digital-api-${STAGE}"
out() { aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
{
  echo "HTTP_API_URL=$(out HttpApiUrl)"
  echo "WEBSOCKET_URL=$(out WebSocketUrl)"
} >> "$GITHUB_ENV"
