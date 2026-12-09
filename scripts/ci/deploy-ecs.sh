#!/usr/bin/env bash
# Points the reports service at the new image and waits until it is healthy.
# The service has a deployment circuit breaker, so ECS also rolls back by itself if the
# new tasks keep failing. We remember the previous task definition for our own rollback step.
set -euo pipefail

CURRENT_TD=$(aws ecs describe-services --cluster "$ECS_CLUSTER_NAME" --services "$ECS_SERVICE_NAME" \
  --query 'services[0].taskDefinition' --output text)
echo "PREVIOUS_TASK_DEFINITION=$CURRENT_TD" >> "$GITHUB_ENV"

aws ecs describe-task-definition --task-definition "$CURRENT_TD" --query 'taskDefinition' |
  jq --arg img "${ECR_REPOSITORY_URL}:${RELEASE}" \
    'del(.taskDefinitionArn,.revision,.status,.requiresAttributes,.compatibilities,.registeredAt,.registeredBy)
     | .containerDefinitions[0].image=$img' > /tmp/td.json
NEW_TD=$(aws ecs register-task-definition --cli-input-json file:///tmp/td.json \
  --query 'taskDefinition.taskDefinitionArn' --output text)

aws ecs update-service --cluster "$ECS_CLUSTER_NAME" --service "$ECS_SERVICE_NAME" \
  --task-definition "$NEW_TD" --output text --query 'service.serviceName'
echo "Waiting for the service to become stable (new tasks healthy, old tasks drained)..."
aws ecs wait services-stable --cluster "$ECS_CLUSTER_NAME" --services "$ECS_SERVICE_NAME"
echo "Reports service is on $NEW_TD"
