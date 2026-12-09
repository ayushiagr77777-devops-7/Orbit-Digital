# Monitoring, alarms and rollback

## The dashboard

Terraform creates one CloudWatch dashboard per stage, titled **Orbit Digital Black Friday war room**. Its link is the Terraform output `dashboard_url`. To open it by hand:

1. AWS Console, region Mumbai (`ap-south-1`).
2. **CloudWatch**, then **Dashboards**.
3. Choose `orbit-digital-<stage>`.

| Panel                                    | What it tells you                                                                                                                          |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Oversold units                           | Must be a flat line at 0. Published every minute by the `oversellCheck` Lambda.                                                            |
| Checkout latency p95                     | How slow the slowest 5 percent of checkouts are.                                                                                           |
| Orders per minute and rejected checkouts | During a doorbuster launch rejections jump as items sell out. That is normal. Confirmed orders dropping while rejections stay flat is not. |
| Lambda invocations, errors, throttles    | Traffic on the public API and whether it is failing or being held back.                                                                    |
| Lambda duration p50 and p95              | Typical and slow request times.                                                                                                            |
| Live updates delivered                   | Messages that reached browsers.                                                                                                            |
| Reports service CPU and memory           | Load on the Fargate tasks.                                                                                                                 |
| Reports load balancer                    | Requests and server errors.                                                                                                                |
| Database CPU and connections             | Load on PostgreSQL. RDS Proxy should keep connections flat.                                                                                |
| DynamoDB throttling                      | The live-updates table.                                                                                                                    |

Business metrics (`CheckoutConfirmed`, `CheckoutRejections`, `OperationDuration`, `OperationErrors`, `WsFanoutDelivered`, `OversoldUnits`) come from the application. It writes JSON log lines in CloudWatch Embedded Metric Format and CloudWatch turns them into metrics. That needs no API call, so it adds no delay to a checkout. Every GraphQL request also logs its operation name, duration and outcome, because every request goes to the same `POST /graphql` address and address-level metrics alone would say nothing useful.

## Logs

All logs are JSON and kept for 14 days.

| Log group                                       | Contents                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| `/aws/lambda/orbit-digital-api-<stage>-graphql` | Every GraphQL request: `requestId`, `operation`, `durationMs`, `outcome`. |
| `/aws/lambda/orbit-digital-api-<stage>-ws*`     | WebSocket connects, messages, disconnects.                                |
| `/aws/lambda/orbit-digital-api-<stage>-migrate` | Migrations applied on each deploy.                                        |
| `/ecs/orbit-digital-<stage>`                    | The reports service.                                                      |

To follow one request: CloudWatch, **Logs Insights**, choose the log group, run:

```
fields @timestamp, msg, operation, durationMs, outcome
| filter requestId = "paste-the-id-here"
| sort @timestamp asc
```

This is a Logs Insights query, not a shell command. `fields` chooses the columns, `filter` keeps matching lines, `sort` orders them by time.

## Alarms

All alarms email the SNS topic (`alert_email`, remember to confirm the subscription). Most also email when they clear.

| Alarm                                                            | Metric                                  | Threshold                          | Why                                                                                                                    |
| ---------------------------------------------------------------- | --------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `api-errors`                                                     | Lambda `graphql` Errors                 | 5 or more a minute, 2 minutes      | Broken code. Also **rolls back a canary**.                                                                             |
| `api-latency-p95`                                                | Lambda `graphql` Duration p95           | over 2 s in 2 of 3 minutes         | Slow is as bad as broken at checkout. Also **rolls back a canary**.                                                    |
| `lambda-throttles`                                               | Lambda `graphql` Throttles              | any                                | Shoppers are being turned away.                                                                                        |
| `lambda-concurrency-near-limit`                                  | Lambda `graphql` ConcurrentExecutions   | 80 percent of reserved concurrency | The step before throttling. Time to decide whether to raise the limit.                                                 |
| `ws-connect-errors`, `ws-default-errors`, `ws-disconnect-errors` | WebSocket Lambdas Errors                | 5 or more a minute, 2 minutes      | Shoppers lose live updates.                                                                                            |
| `http-api-5xx` (serverless.yml)                                  | API Gateway 5xx                         | 5 or more a minute, 2 minutes      | Errors seen by shoppers, including ones Lambda never saw.                                                              |
| `http-api-latency-p95` (serverless.yml)                          | API Gateway Latency p95                 | over 2 s                           | Latency as the shopper sees it.                                                                                        |
| `alb-5xx`                                                        | ALB target 5xx                          | 5 or more, 2 minutes               | Reports are failing.                                                                                                   |
| `alb-response-time-high`                                         | ALB TargetResponseTime p95              | over 2 s, 3 minutes                | Reports are slow.                                                                                                      |
| `unhealthy-tasks`                                                | ALB UnHealthyHostCount                  | 1 or more for 3 minutes            | A reports task is failing its health check.                                                                            |
| `ecs-cpu-high`, `ecs-memory-high`                                | ECS service                             | over 85 percent for 5 minutes      | Autoscaling may be at its maximum.                                                                                     |
| `db-cpu-high`                                                    | RDS CPU                                 | over 80 percent for 10 minutes     | The database is the one part that does not scale on its own.                                                           |
| `db-memory-low`                                                  | RDS FreeableMemory                      | under 100 MB                       | Next step is swapping and slow queries.                                                                                |
| `db-storage-low`                                                 | RDS FreeStorageSpace                    | under 3 GB                         | Storage autoscaling may have hit its 100 GB cap.                                                                       |
| `db-connections-high`                                            | RDS DatabaseConnections                 | over 60                            | RDS Proxy should keep this low, so something bypasses it or is stuck.                                                  |
| `proxy-client-connections-high`                                  | RDS Proxy ClientConnections             | over 400                           | Many Lambda copies are connected.                                                                                      |
| `dynamodb-throttles`                                             | DynamoDB ThrottledRequests              | any                                | Live updates are being held back.                                                                                      |
| `oversold-units`                                                 | `OversoldUnits`                         | over 0                             | **Critical.** The zero-overselling guarantee is broken. Should never fire: the database itself forbids negative stock. |
| `checkout-rejections-high`                                       | `CheckoutRejections`                    | over 500 a minute for 3 minutes    | Normal during a doorbuster rush, suspicious otherwise.                                                                 |
| `checkout-latency-p95`                                           | `OperationDuration` for `Checkout`, p95 | over 1.5 s                         | The most important operation, measured on its own.                                                                     |

Thresholds are starting points. Tune them after a load test in your own account.

Low-stock emails go to the same topic. They are sent once, when a product crosses its threshold, not on every order after that.

## Rollback, layer by layer

| Layer                        | Automatic                                                                                                                                                                                                                      | By hand                                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GraphQL API (Lambda)         | CodeDeploy canary: if `api-errors` or `api-latency-p95` fires while traffic is shifting, traffic goes back to the old version. If a later smoke test fails, the pipeline points the `live` alias back at the previous version. | Rollback workflow, `api-only`: redeploys an earlier commit. Or AWS Console, **Lambda**, the `graphql` function, **Aliases**, `live`, **Edit**, choose the previous version. |
| Reports service (ECS)        | Deployment circuit breaker: if new tasks keep failing their health check, ECS returns to the last working task definition. The pipeline also puts back the previous task definition on any failure.                            | Rollback workflow, `reports-only`. Or AWS Console, **ECS**, the service, **Update**, choose the previous task definition revision.                                          |
| Storefront (S3 + CloudFront) | On a smoke-test failure the pipeline copies the previous release's `index.html` back and invalidates it. Takes seconds.                                                                                                        | Rollback workflow, `storefront-only`.                                                                                                                                       |
| Database                     | Migrations are expand and contract: they only add, so the old code works on the new schema and nothing needs undoing.                                                                                                          | Last resort: AWS Console, **RDS**, **Automated backups**, restore to a point in time (creates a new instance; then point the proxy at it).                                  |

### Why the storefront does not switch the CloudFront origin path

The brief suggested switching CloudFront's origin path to the new release folder. Changing a distribution takes several minutes to spread to every edge location, which is slow exactly when a rollback is urgent. Here every release keeps its files under `releases/<commit>/`, and switching is one small copy of `index.html` plus an invalidation of that one file. Old releases keep working because their files are still there (kept for 30 days).

### The Rollback workflow

1. Find the last good commit: **Actions**, **Deploy**, the last green run before the bad one. Copy its full commit SHA.
2. **Actions**, **Rollback**, **Run workflow**.
3. Choose the stage, paste the SHA, choose `all`, `api-only`, `reports-only` or `storefront-only`.
4. For `prod`, approve the run.

It points the storefront at that release, the reports service at that image (still in ECR, the last 10 are kept), and redeploys that commit's Lambda code. Then it runs the full smoke test.

### Practising it

In `dev`, push a commit that makes `/health` return 500. The API smoke test fails, the failure step points every layer back, and the workflow fails red. The job summary shows which versions it went back to. Then revert the commit.
