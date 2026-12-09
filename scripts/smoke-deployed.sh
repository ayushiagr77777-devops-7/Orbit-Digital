#!/usr/bin/env bash
# Checks a deployed environment from the outside.
#   usage: [ADMIN_TOKEN=...] scripts/smoke-deployed.sh <api-base-url> [website-url]
#   -f  curl fails on HTTP errors   -s  quiet   -S  still show errors   --max-time  give up after N seconds
set -euo pipefail
API="${1:?usage: smoke-deployed.sh <api-base-url> [website-url]}"
SITE="${2:-}"
fail() { echo "SMOKE TEST FAILED: $1"; exit 1; }
gql() { curl -fsS --max-time 15 -H 'content-type: application/json' "$@"; }

echo "1. health endpoint"
curl -fsS --max-time 10 "$API/health" | grep '"status":"ok"' >/dev/null || fail "health"

echo "2. public catalogue query returns products"
gql -d '{"query":"{ products { id } }"}' "$API/graphql" | grep '"id"' >/dev/null || fail "products query"

echo "3. admin data is refused without the token"
gql -d '{"query":"{ saleSummary { totalOrders } }"}' "$API/graphql" | grep 'FORBIDDEN' >/dev/null || fail "admin query was not refused"

echo "4. introspection is off in production (skip locally with SKIP_INTROSPECTION=1)"
# No -f here: a refused introspection query is an HTTP 400, which is the good outcome.
if [ -z "${SKIP_INTROSPECTION:-}" ]; then
  BODY=$(curl -sS --max-time 15 -H 'content-type: application/json' -d '{"query":"{ __schema { types { name } } }"}' "$API/graphql")
  if grep '"types"' >/dev/null <<< "$BODY"; then fail "introspection is enabled"; fi
fi

# The hidden TEST-SMOKE product has a fixed id (packages/core/src/seed/catalogue.ts).
# It is never listed or counted in reports. Each run uses a new email and idempotency key.
SMOKE_PRODUCT_ID="00000000-0000-4000-8000-00000000500e"
RUN_ID="$(date +%s)-$RANDOM"
echo "5. checkout of the hidden test product"
BODY=$(gql -d "{\"query\":\"mutation(\$i: CheckoutInput!){ checkout(input:\$i){ status failedLines { reason } } }\",\"variables\":{\"i\":{\"email\":\"smoke-${RUN_ID}@example.com\",\"idempotencyKey\":\"smoke-${RUN_ID}-0000000000\",\"lines\":[{\"productId\":\"${SMOKE_PRODUCT_ID}\",\"quantity\":1}]}}}" "$API/graphql")
if grep '"CONFIRMED"' >/dev/null <<< "$BODY"; then
  echo "   order confirmed"
elif grep 'SALE_NOT_LIVE' >/dev/null <<< "$BODY"; then
  echo "   sale is not live, so checkout correctly refused (the path still works end to end)"
else
  fail "checkout: $BODY"
fi

if [ -n "${ADMIN_TOKEN:-}" ]; then
  echo "6. sale summary with the admin token (goes through Lambda to the Fargate reports service)"
  BODY=$(gql -H "x-admin-token: ${ADMIN_TOKEN}" -d '{"query":"{ saleSummary { totalOrders oversoldUnits } }"}' "$API/graphql")
  grep '"oversoldUnits":0' >/dev/null <<< "$BODY" || fail "saleSummary: $BODY"
  echo "   oversoldUnits = 0"
fi

if [ -n "$SITE" ]; then
  echo "7. website serves the app (HTTP 200)"
  curl -fsS --max-time 15 "$SITE/" | grep '<div id="root"' >/dev/null || fail "website index"
  ASSET=$(curl -fsS --max-time 15 "$SITE/" | grep -o '/releases/[^"]*\.js' | head -1)
  [ -n "$ASSET" ] || fail "no script found in index.html"
  curl -fsS --max-time 15 -o /dev/null "$SITE$ASSET" || fail "script file missing"
fi
echo "All smoke checks passed"
