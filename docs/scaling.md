# Scaling for Black Friday

The sale opens at a known minute, and most of the traffic arrives in the first few. Each layer is set up either to absorb that by itself or to be warmed up ahead of time.

| Layer                            | How it scales                                                                                                                                           | Limit and why                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| CloudFront + S3                  | AWS edge network. Hashed files are cached for a year, so almost nothing reaches S3.                                                                     | None in practice.                                                                                                               |
| API Gateway (HTTP and WebSocket) | Managed by AWS.                                                                                                                                         | Stage throttling: 1000 requests a second, bursts of 2000 in prod (50 and 100 in dev). A brake on bots and on accidental floods. |
| Lambda `graphql`                 | AWS starts more copies as requests arrive, in milliseconds.                                                                                             | **Reserved concurrency 50 in prod.** This is a ceiling on purpose, see below.                                                   |
| Lambda pre-warming (optional)    | Scheduled provisioned concurrency on the `live` alias: copies already started before the doors open, so the first shoppers do not wait for cold starts. | Set `saleWarmCapacity` and the two cron times in `serverless.yml`. Off by default because it costs money every hour it is on.   |
| WebSocket Lambdas                | One short call per message.                                                                                                                             | Account concurrency.                                                                                                            |
| DynamoDB                         | On-demand billing, scales with traffic.                                                                                                                 | None in practice.                                                                                                               |
| Reports service (Fargate)        | Target tracking: CPU at 60 percent, and about 400 requests per task per minute.                                                                         | 1 to 4 tasks. Optional scheduled scale-up before the sale (`sale_scale_up_cron`).                                               |
| RDS Proxy                        | Shares connections.                                                                                                                                     | A share of the database's connection limit (80 percent).                                                                        |
| RDS PostgreSQL                   | Storage grows by itself up to 100 GB. CPU and memory do not.                                                                                            | `db_instance_class`. The database is the one fixed-size part, which is why everything in front of it is limited.                |

## Why the Lambda limit protects the database

Every Lambda copy keeps up to 2 database connections (`DB_POOL_MAX=2`). 50 copies are at most 100 connections to RDS Proxy. The proxy turns those into at most 80 percent of what PostgreSQL allows. On `db.t4g.micro` (1 GB of memory) that is roughly 65 real connections. The reports tasks add up to 4 times 5.

A checkout runs in a transaction, and RDS Proxy keeps one real connection reserved for a caller until its transaction ends ("pinning"). A checkout transaction takes a few milliseconds, so one real connection still serves hundreds of checkouts a second.

Without the limit, a big enough spike would start thousands of Lambda copies, each asking for connections, and PostgreSQL would start refusing them. That looks like an outage. With the limit, the excess waits briefly at Lambda or is throttled with a clear error. The `lambda-concurrency-near-limit` alarm says when it is time to raise both the limit and the database size together.

## Why stock correctness does not depend on scale

Zero overselling comes from the database, not from the number of servers: the stock check and the decrement are one atomic SQL statement, and a `CHECK (stock >= 0)` rule backs it up. Adding more Lambda copies adds more waiting on the same row lock, never a wrong answer. The load test shows it: 590 doorbuster units and 590 confirmed orders, with thousands of rejected attempts.

## Before the sale: a checklist

1. Run the load test against `dev` at `medium` (see `docs/loadtest.md`) and read the dashboard.
2. If the database CPU went above about 60 percent, raise `db_instance_class` and apply. That is the one change that needs a few minutes of planning.
3. Set the warm-up times: `sale_scale_up_cron` for Fargate in Terraform and `saleWarmCapacity` with its cron times in `serverless.yml`. Deploy both.
4. Turn on WAF (`enable_waf = true`) if bots are expected.
5. Set the sale window in the war room.
6. During the sale, keep the dashboard open. The `oversold-units` panel must stay at 0.

## What production would add

- Aurora Serverless v2, which grows its capacity in seconds, with a read replica for reports.
- A waiting room in front of checkout for the biggest doorbusters.
- One NAT gateway per availability zone and a Multi-AZ database (both are Terraform variables already).
