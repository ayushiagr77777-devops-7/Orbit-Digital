#!/usr/bin/env bash
# Reads every non-secret setting Terraform published under /orbit-digital/<stage>/ and exports it
# for the later steps of the job. Example: /orbit-digital/dev/ecs/cluster-name -> ECS_CLUSTER_NAME.
#   -e  stop on the first error     -u  error on unset variables
#   -o pipefail  a failure anywhere in a pipe fails the whole pipe
set -euo pipefail

aws ssm get-parameters-by-path \
  --path "/orbit-digital/${STAGE}" --recursive --query 'Parameters[].[Name,Value]' --output json |
  jq -r --arg p "/orbit-digital/${STAGE}/" '.[] | [(.[0] | ltrimstr($p) | gsub("[/-]"; "_") | ascii_upcase), .[1]] | "\(.[0])=\(.[1])"' |
  while IFS= read -r line; do
    echo "$line" >> "$GITHUB_ENV"
  done
echo "Loaded settings for stage ${STAGE}"
