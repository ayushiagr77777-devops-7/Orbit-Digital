#!/usr/bin/env bash
# Frontend release in three safe steps:
#  1. Upload the new files under releases/<sha>/. Hashed names, never overwritten, cached long.
#  2. Remember which release is live now (for rollback).
#  3. Copy the new index.html to the bucket root and clear its CloudFront cache. This single
#     small copy is the switch. Rolling back is the same copy of an older index.html.
set -euo pipefail
DIST="apps/frontend/dist"
BUCKET="s3://${WEB_BUCKET}"

aws s3 sync "$DIST" "${BUCKET}/releases/${RELEASE}/" --exclude "index.html" \
  --cache-control "public,max-age=31536000,immutable" --only-show-errors
aws s3 cp "$DIST/index.html" "${BUCKET}/releases/${RELEASE}/index.html" \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8" --only-show-errors

PREVIOUS=$(aws s3 cp "${BUCKET}/current-release.txt" - 2>/dev/null || true)
echo "PREVIOUS_RELEASE=${PREVIOUS}" >> "$GITHUB_ENV"

aws s3 cp "$DIST/index.html" "${BUCKET}/index.html" \
  --cache-control "no-cache" --content-type "text/html; charset=utf-8" --only-show-errors
printf '%s' "$RELEASE" | aws s3 cp - "${BUCKET}/current-release.txt" --content-type text/plain --cache-control no-cache
aws cloudfront create-invalidation --distribution-id "$WEB_DISTRIBUTION_ID" --paths "/index.html" "/" "/current-release.txt" \
  --query 'Invalidation.Id' --output text
echo "Storefront release ${RELEASE} is live (previous: ${PREVIOUS:-none})"
