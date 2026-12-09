#!/usr/bin/env bash
# Points the live website at an existing release. Needs RELEASE (a git commit) whose files
# are still in the bucket under releases/<commit>/. Takes seconds and changes no other file.
set -euo pipefail
BUCKET="s3://${WEB_BUCKET}"
aws s3 ls "${BUCKET}/releases/${RELEASE}/index.html" >/dev/null || { echo "No stored release ${RELEASE}. Releases older than 30 days are deleted."; exit 1; }
aws s3 cp "${BUCKET}/releases/${RELEASE}/index.html" "${BUCKET}/index.html" \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8" --only-show-errors
printf '%s' "$RELEASE" | aws s3 cp - "${BUCKET}/current-release.txt" --content-type text/plain --cache-control no-cache
aws cloudfront create-invalidation --distribution-id "$WEB_DISTRIBUTION_ID" --paths "/index.html" "/" "/current-release.txt" --query 'Invalidation.Id' --output text
echo "Storefront is now on release ${RELEASE}"
