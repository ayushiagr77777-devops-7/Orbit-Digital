# Orbit Digital

**Electronics that move at your speed.**

Orbit Digital is an online electronics store running a **Black Friday flash sale**, with a live inventory system behind it. It is a DevOps showcase: the shop is real and usable, and the engineering behind it (zero overselling under load, live stock, AWS infrastructure, CI/CD, monitoring, scaling and rollback) is the point.

## The business problem

On Black Friday thousands of shoppers try to buy limited stock at the same moment. A naive system **oversells**: it accepts more orders than it has stock, which means cancelled orders, refunds and angry customers. Downtime during the sale means lost revenue.

Orbit Digital:

- guarantees **zero overselling**, even under heavy concurrent load,
- shows every shopper **live stock counts** without refreshing,
- gives the ops team a live **war room**: stock dropping, sold-out items, low-stock alerts, orders per minute,
- lets the warehouse restock while everyone watches it happen,
- reports sell-through, time to sell out, the busiest hours and restock advice.

## Screenshots

> Placeholders. Add your own captures from the deployed site.

| Home                   | Product                   | War room                   | Reports                   |
| ---------------------- | ------------------------- | -------------------------- | ------------------------- |
| `docs/images/home.png` | `docs/images/product.png` | `docs/images/war-room.png` | `docs/images/reports.png` |

## The 8 unique features

| Feature                                    | How it works                                                                                                                                               | Where                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Zero-overselling guarantee** (#22)       | One atomic SQL statement per line: `UPDATE ... SET stock = stock - qty WHERE id = ... AND stock >= qty RETURNING stock`, plus a `CHECK (stock >= 0)` rule. | `packages/core/src/services/checkout.ts`, [docs/database.md](docs/database.md) |
| **Live stock counts** (#4)                 | GraphQL subscriptions over WebSocket. Natively in the container, API Gateway WebSocket + DynamoDB on Lambda.                                               | `packages/core/src/ws/`, `packages/core/src/pubsub/`                           |
| **All-or-nothing checkout** (#23)          | One transaction for the whole cart; one failed line rolls everything back. Rows locked in product-id order, so no deadlocks.                               | `packages/core/src/services/checkout.ts`                                       |
| **Duplicate-order protection** (#25)       | A client-made idempotency key with a unique constraint. A repeated key returns the first order.                                                            | `packages/core/src/services/checkout.ts`                                       |
| **Per-customer limits against bots** (#24) | Counted per email per product in the same transaction (1 per doorbuster, 2 otherwise).                                                                     | `packages/core/src/services/checkout.ts`                                       |
| **The Black Friday war room** (#9 to #11)  | Live stock board, live order feed with orders per minute, low-stock alerts with an email.                                                                  | `apps/frontend/src/admin/WarRoom.tsx`                                          |
| **Sale analytics** (#17, #18, #20)         | Sell-through, time to sell out, restock suggestions, served by the private Fargate service.                                                                | `packages/core/src/reports/local.ts`                                           |
| **Proof of correctness** (#21)             | `oversoldUnits` computed from independent evidence. Shown in the admin console, published every minute as a metric, with an alarm if it is ever above 0.   | `packages/core/src/reports/local.ts`, `apps/lambda-api/src/jobs.ts`            |

All **29 features**, and every requirement of the brief, are mapped to their files in [docs/checklist.md](docs/checklist.md).

## Architecture

```
Browser (React) --HTTPS--> CloudFront --> private S3 (the app)
Browser --HTTPS--> API Gateway HTTP API ------> Lambda "graphql" --+--> RDS Proxy --> RDS PostgreSQL
Browser --WSS----> API Gateway WebSocket API --> Lambda "ws*"      |        ^
                                                    |              |        |
                                                 DynamoDB          +--> internal ALB --> ECS Fargate "reports"
GitHub Actions --OIDC--> Terraform, ECR, ECS, Serverless Framework, S3
CloudWatch (logs, metrics, alarms, dashboard) --> SNS email
```

The full diagram and four request walkthroughs are in [docs/architecture.md](docs/architecture.md).

**One GraphQL codebase, two runtimes.** The GraphQL schema and resolvers are written once in `packages/core`, split into modules (`catalog`, `sale`, `orders`, `inventory`, `reports`). `apps/lambda-api` runs them in AWS Lambda for the public shop. `apps/fargate-api` runs the same code in a container: in AWS with `MODULES=reports` as the private reports service, locally with `MODULES=all` as the whole backend. Which runtime serves which module is a deployment decision, not a code change.

| Runtime | Serves                                           | Why                                                                                     |
| ------- | ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Lambda  | Features #1 to #15 and all 8 business rules (23) | Short, bursty requests. Scales in seconds on Black Friday, costs nothing when idle.     |
| Fargate | Reports, features #16 to #21 (6)                 | Heavier aggregate SQL. Private, behind an internal load balancer only Lambda can reach. |

## Quick start (local, no AWS account needed)

You need Node.js 24 (see `.nvmrc`; 22 also works locally) and Docker.

```
npm install
```

Installs every package of every workspace (`packages/*` and `apps/*`) in one go.

```
cp .env.example .env
```

Copies the example settings. Nothing in it is a real secret. `DB_HOST_PORT=5433` makes the database listen on 5433, so it does not clash with a PostgreSQL that may already use 5432.

```
docker compose up -d
```

`up` creates and starts the containers, `-d` ("detached") returns to the prompt while they keep running. It starts PostgreSQL, runs the migrations and the seed once, starts the API on http://localhost:4000 and the shop on http://localhost:5173.

> If the first image build hangs while installing packages, your Docker containers probably cannot resolve DNS. Build once with host networking, then run `docker compose up -d` again:
> `docker build --network host -f apps/fargate-api/Dockerfile -t orbit-digital-api:local .`
> `docker build --network host -f apps/frontend/Dockerfile.dev -t orbit-digital-frontend:local .`
> `--network host` lets the build use your computer's network, `-f` names the Dockerfile, `-t` names the image, and the final `.` is the build folder.

Then:

- Shop: http://localhost:5173
- War room: http://localhost:5173/admin, token `local-admin-token-change-me`
- API explorer: http://localhost:4000/graphql

Quick checks from the terminal:

```
./scripts/smoke-local.sh
node scripts/ws-check.mjs
```

The first asks the API for its health, the sale, the products, and proves admin data is refused without the token. The second opens real WebSocket connections, buys one item and shows the shopper receiving the live stock change and the admin receiving the live order.

Stop everything:

```
docker compose down
```

Stops and removes the containers. The data stays in a Docker volume. Add `-v` to delete it too and start empty next time.

### Tests

```
npm test
```

Runs every workspace's tests: core unit and integration tests (they need the database container; each test file makes and deletes its own temporary database), Lambda handler tests, and frontend component tests. The headline test fires 200 checkouts at once at a product with 10 in stock and checks that exactly 10 succeed.

```
npm run lint
npm run typecheck
```

ESLint and the TypeScript compiler over every workspace.

### Load test

```
docker run --rm --network host -u "$(id -u):$(id -g)" -v "$PWD:/work" -w /work grafana/k6:2.4.0 run -e RESET=1 -e ADMIN_TOKEN=local-admin-token-change-me loadtest/blackfriday.js
```

Simulates the sale opening and ends with `oversoldUnits = 0`. Every flag is explained in [docs/loadtest.md](docs/loadtest.md).

## Quick deploy

1. Create the Terraform state bucket in the AWS Console.
2. Run the first `terraform apply` from your computer. It creates the infrastructure and the GitHub roles.
3. Confirm the alert email.
4. Add the role ARNs and the Serverless access key to two GitHub Environments, `dev` and `prod`.
5. Push to `main`. The pipeline deploys `dev`: infrastructure, migrations, Fargate, Lambda with a canary, and the storefront, with smoke tests and automatic rollback.
6. Run the Deploy workflow by hand for `prod` and approve it.

Every step, and the teardown, is in [docs/deploy.md](docs/deploy.md).

## Documentation

| Document                                                                 | What is in it                                                                   |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md)                             | Diagram, who does what, request walkthroughs                                    |
| [docs/deploy.md](docs/deploy.md)                                         | Prerequisites, one-time setup, first deployment, testing, teardown              |
| [docs/security-iam.md](docs/security-iam.md)                             | Every IAM role and why, network isolation, secrets, OIDC, GraphQL hardening     |
| [docs/cicd.md](docs/cicd.md)                                             | Pipeline diagram and every step                                                 |
| [docs/database.md](docs/database.md)                                     | Schema, overselling protection, RDS Proxy, migrations, backups                  |
| [docs/monitoring-rollback.md](docs/monitoring-rollback.md)               | Dashboard, alarms (metric, threshold, why), rollback per layer                  |
| [docs/scaling.md](docs/scaling.md)                                       | How each layer scales on Black Friday                                           |
| [docs/decisions.md](docs/decisions.md)                                   | Key decisions and trade-offs, differences from the brief, production next steps |
| [docs/cost.md](docs/cost.md)                                             | Rough monthly cost and how to keep it low                                       |
| [docs/loadtest.md](docs/loadtest.md)                                     | Running the Black Friday simulator and what to watch                            |
| [docs/loom-script.md](docs/loom-script.md)                               | An 8 to 12 minute demo script                                                   |
| [docs/lambda.md](docs/lambda.md), [docs/terraform.md](docs/terraform.md) | Notes on the Lambda adapter and the Terraform modules                           |
| [docs/checklist.md](docs/checklist.md)                                   | Every feature and requirement, and where it is implemented                      |

## Repository layout

```
packages/core        GraphQL schema modules, resolvers, database, live updates, reports clients
apps/lambda-api      Lambda handlers (graphql, ws, migrate, oversellCheck) and serverless.yml
apps/fargate-api     Node HTTP server around the core, Dockerfile
apps/frontend        React storefront and admin console
infra/terraform      AWS infrastructure (network, data, fargate, lambda_support, observability, web, github_oidc, params)
.github/workflows    ci.yml, deploy.yml, rollback.yml
scripts              local checks and the pipeline's helper scripts
loadtest             k6 Black Friday simulator
docs                 design and operations documents
```

## Out of scope (future work)

Real payments (orders are treated as authorized; Razorpay or Stripe would plug in at checkout), user accounts, shipping and emails to shoppers. Admin access uses a shared token kept in Secrets Manager; Amazon Cognito is the production upgrade.

## Original branding

Orbit Digital follows the general layout habits of Indian electronics retailers (big search, category bar, deal rails, MRP struck through, EMI lines) but its name, logo, colours, illustrations and text are its own. All product brands in the catalogue are invented. No real product photos or logos are used.
