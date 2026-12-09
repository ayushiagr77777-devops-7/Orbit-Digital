#!/usr/bin/env bash
# Writes a short deployment report to the GitHub job summary page.
#   usage: scripts/ci/summary.sh <outcome>
set -uo pipefail
{
  echo "## Orbit Digital deployment: ${STAGE}"
  echo
  echo "| Item | Value |"
  echo "| --- | --- |"
  echo "| Result | ${1:-unknown} |"
  echo "| Commit | \`${RELEASE}\` |"
  echo "| Website | ${WEB_ORIGIN:-not reached} |"
  echo "| GraphQL API | ${HTTP_API_URL:-not reached}/graphql |"
  echo "| WebSocket | ${WEBSOCKET_URL:-not reached} |"
  echo "| Lambda alias before | ${PREVIOUS_LAMBDA_VERSION:-none} |"
  echo "| Reports task definition before | ${PREVIOUS_TASK_DEFINITION:-none} |"
  echo "| Storefront release before | ${PREVIOUS_RELEASE:-none} |"
} >> "$GITHUB_STEP_SUMMARY"
