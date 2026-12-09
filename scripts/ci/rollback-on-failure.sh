#!/usr/bin/env bash
# Runs only when a deploy step failed. Puts every layer back on the previous version.
# During the canary, CodeDeploy already moves Lambda traffic back by itself. This also covers
# a failure AFTER the canary finished (for example a smoke test), by re-pointing the alias.
# The database is not rolled back: migrations are additive, so old code works on the new schema.
set -uo pipefail

if [ -n "${PREVIOUS_LAMBDA_VERSION:-}" ] && [ "${PREVIOUS_LAMBDA_VERSION}" != "None" ]; then
  echo "GraphQL API: pointing the live alias back to version ${PREVIOUS_LAMBDA_VERSION}"
  aws lambda update-alias --function-name "orbit-digital-api-${STAGE}-graphql" --name live \
    --function-version "$PREVIOUS_LAMBDA_VERSION" --routing-config '{}' --query 'FunctionVersion' --output text
fi

if [ -n "${PREVIOUS_TASK_DEFINITION:-}" ]; then
  echo "Reports service: going back to ${PREVIOUS_TASK_DEFINITION}"
  aws ecs update-service --cluster "$ECS_CLUSTER_NAME" --service "$ECS_SERVICE_NAME" \
    --task-definition "$PREVIOUS_TASK_DEFINITION" --query 'service.serviceName' --output text
fi

if [ -n "${PREVIOUS_RELEASE:-}" ]; then
  echo "Storefront: going back to release ${PREVIOUS_RELEASE}"
  BUCKET="s3://${WEB_BUCKET}"
  aws s3 cp "${BUCKET}/releases/${PREVIOUS_RELEASE}/index.html" "${BUCKET}/index.html" \
    --cache-control "no-cache" --content-type "text/html; charset=utf-8" --only-show-errors
  printf '%s' "$PREVIOUS_RELEASE" | aws s3 cp - "${BUCKET}/current-release.txt" --content-type text/plain --cache-control no-cache
  aws cloudfront create-invalidation --distribution-id "$WEB_DISTRIBUTION_ID" --paths "/index.html" "/" "/current-release.txt" --query 'Invalidation.Id' --output text
fi
