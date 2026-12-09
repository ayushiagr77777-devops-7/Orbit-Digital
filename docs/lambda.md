# Lambda API

This is the part of the system that runs on AWS Lambda. It serves the public GraphQL API and the live-update WebSocket API. It uses the same GraphQL code as the Fargate service. Only the thin wrapper around it is different.

## What is in `apps/lambda-api`

| File                    | What it does                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/runtime.ts`        | Builds the database pool, schema, DynamoDB store and other long-lived parts once per container. A warm Lambda reuses them. |
| `src/http.ts`           | The GraphQL handler (`POST /graphql`) and the health handler (`GET /health`).                                              |
| `src/ws.ts`             | The three WebSocket routes: `$connect`, `$disconnect` and `$default`.                                                      |
| `build.mjs`             | Bundles each entry into one small file with esbuild, so cold starts stay fast.                                             |
| `serverless.yml`        | Describes the functions, both APIs and the canary rollout.                                                                 |
| `test/handlers.test.ts` | Tests the handlers with fake dependencies. No AWS and no database needed.                                                  |

## How live updates work on Lambda

A Lambda cannot keep a browser connection open. So the flow is different from Fargate:

1. The browser opens a WebSocket to API Gateway. `$connect` saves the connection in DynamoDB and answers with the header `Sec-WebSocket-Protocol: graphql-transport-ws`. Without that header the browser closes the socket at once.
2. The browser sends `connection_init`. The admin token travels in this message, not in the URL, because URLs end up in logs.
3. The browser sends `subscribe`. The subscription is saved in DynamoDB.
4. A checkout or restock runs on the HTTP function. After the database COMMIT, it publishes an event. The publisher looks up who is subscribed, runs each browser's own query on the event, and sends the answer through the API Gateway Management API.
5. If API Gateway says the browser is gone (HTTP 410), the connection is deleted.

The WebSocket functions work out the Management API address from the incoming event. The HTTP function gets it from an environment variable. This avoids a circular dependency in CloudFormation.

## Where the settings come from

Terraform writes non-secret values to SSM Parameter Store under `/orbit-digital/<stage>/`. `serverless.yml` reads them. Secrets (database password, admin token) are never copied. Only their ARNs are passed, and the code reads the value from Secrets Manager at runtime.

| SSM parameter                    | Meaning                                             |
| -------------------------------- | --------------------------------------------------- |
| `lambda/role-arn`                | The least-privilege execution role                  |
| `lambda/security-group-id`       | Security group for the functions                    |
| `network/private-subnet-ids`     | Comma-separated private subnet IDs                  |
| `web/origin`                     | The website address allowed by CORS                 |
| `db/proxy-host`, `db/secret-arn` | RDS Proxy address and the secret with the login     |
| `admin-token/secret-arn`         | The admin token secret                              |
| `reports/url`                    | The internal address of the Fargate reports service |
| `alerts/topic-arn`               | SNS topic for low-stock emails                      |
| `ws/table-name`                  | DynamoDB table for connections                      |
| `codedeploy/role-arn`            | Role CodeDeploy uses to shift traffic               |
| `alarms/api-errors-name`         | The alarm that triggers an automatic rollback       |

## Canary rollout

In `serverless.yml` the HTTP API calls an alias named `live`, not the raw function. A CodeDeploy deployment group moves traffic to each new version in steps. In production it sends 10 percent first and waits 5 minutes. If the error alarm fires, CodeDeploy rolls back by itself. In `dev` the rollout is instant. This is plain CloudFormation, so there is no plugin to keep up to date.

## Run it locally

Build and test (these commands only touch your machine):

```
npm run build --workspace @orbit/lambda-api
npm test --workspace @orbit/lambda-api
```

- `npm run build` runs the `build` script of one workspace (a package inside this repo). `--workspace` picks that package.
- `npm test` runs its tests with Vitest.

## Deploy (done by the pipeline, not by hand)

Serverless Framework v4 needs a `SERVERLESS_ACCESS_KEY` (free account) even to package. The pipeline stores it as a GitHub secret. `serverless.yml` also sets API Gateway throttling, two API Gateway alarms and optional scheduled provisioned concurrency for the sale (`saleWarmCapacity`). Nothing here has been deployed.
