#!/usr/bin/env bash
# Quick check of a running API (default: the local Docker Compose stack).
#   ./scripts/smoke-local.sh                      uses http://localhost:4000
#   API_URL=http://host:4000 ADMIN_TOKEN=x ./scripts/smoke-local.sh
# Flags used: curl -s (quiet) -S (still show errors) -X POST (send a POST)
#             -H (add a header) -d (the request body)
set -euo pipefail
API_URL="${API_URL:-http://localhost:4000}"
ADMIN_TOKEN="${ADMIN_TOKEN:-local-admin-token-change-me}"

gql() { # gql '<query>' [extra curl args...]
  local q="$1"; shift
  curl -sS -X POST "$API_URL/graphql" -H 'content-type: application/json' "$@" -d "$(python3 -c 'import json,sys;print(json.dumps({"query":sys.argv[1]}))' "$q")"
}

echo "1. health:";            curl -sS "$API_URL/health"; echo
echo "2. sale:";              gql '{ currentSale { name status startsAt endsAt } }'; echo
echo "3. product count:";     gql '{ products { sku } }' | python3 -c 'import json,sys;print(len(json.load(sys.stdin)["data"]["products"]),"products")'
echo "4. admin without token (must be FORBIDDEN):"
gql '{ saleSummary { totalOrders } }' | python3 -c 'import json,sys;print(json.load(sys.stdin)["errors"][0]["extensions"]["code"])'
echo "5. oversoldUnits with token (must be 0):"
gql '{ saleSummary { totalOrders oversoldUnits } }' -H "x-admin-token: $ADMIN_TOKEN"; echo
