# Key decisions and trade-offs

This page records why things are built the way they are, and what each choice costs. It is written for a reviewer who wants to challenge the design. Sections marked "pending" are decisions already made but not yet built; they will be confirmed in the phase that builds them.

## 1. GraphQL instead of REST

**Why GraphQL fits this app**

- **Live updates live in the same contract.** Stock, orders, alerts and the sale status are subscriptions in the same typed schema as the queries. With REST we would add a second, separate mechanism for live data.
- **One API in front of two backends.** The browser talks to a single `/graphql` endpoint. Behind it, some fields are answered by Lambda and the reports fields are answered by the private Fargate service. The browser does not need to know.
- **Each screen asks for exactly the fields it needs.** The home page needs price and stock; the war room needs more. Nobody downloads fields they do not show.
- **Fewer round trips during the spike.** A page that needs the sale, the products and their stock makes one request, not three.
- **A typed contract.** The schema is the documentation, and invalid requests are rejected before any code runs.

**Known trade-offs, and what we did about them**

| Trade-off                                                                         | What we did                                                                                                                  |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Everything is `POST /graphql`, so URL-based monitoring and caching do not work.   | Every request is logged and measured by GraphQL _operation name_ (latency and errors per operation, as CloudWatch metrics).  |
| A client can ask for something expensive.                                         | Depth, cost, token and alias limits (GraphQL Armor), applied to HTTP and to WebSocket subscribe messages alike.              |
| CDNs cannot cache POST requests.                                                  | Not solved yet. The future step is **persisted queries over GET**, so a CDN can cache public reads such as the product list. |
| N+1 database queries when resolving nested fields.                                | DataLoader batches lookups per request (for example every product in an order is loaded in one query).                       |
| Payment webhooks and similar machine-to-machine callbacks are awkward in GraphQL. | Out of scope now. In a real system those would stay as plain REST endpoints next to GraphQL.                                 |

## 2. One GraphQL codebase, two runtimes

`packages/core` holds the schema (split into modules), resolvers, database layer and live-update code. It has no idea whether it runs in Lambda or in a container. Two thin adapters wrap it:

- `apps/lambda-api` serves catalog, sale, orders and inventory, and forwards report fields to the Fargate service.
- `apps/fargate-api` serves the reports in AWS, and the whole schema locally.

`buildSchema({ modules })` builds a schema from only the chosen modules. A module can depend on another module's _types_ without exposing its _operations_: the reports-only service reuses the `Product` type but has no `products` query, no mutations and no subscriptions (a test checks this).

Two small interfaces hide the differences between runtimes:

- `PubSub`: in-memory (local and Fargate, used with native `graphql-ws`) or API Gateway plus DynamoDB (Lambda).
- `ReportsClient`: runs the SQL in-process (local and inside Fargate) or calls the Fargate service over HTTP (Lambda).

**Cost:** two runtimes to operate and test. **Gain:** which runtime serves which module is a deployment decision, not a code change, and the whole app still runs on a laptop.

## 3. Why split Lambda and Fargate at all

| Work                                       | Where   | Reason                                                                                                                                                                                          |
| ------------------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browsing, checkout, restock, subscriptions | Lambda  | Short, bursty requests. Black Friday traffic is exactly what Lambda scales for, and it costs nothing when idle.                                                                                 |
| Reports and analytics                      | Fargate | Heavier aggregate SQL that can run longer. A steady service with auto scaling is a better fit than a function. It also shows a private, internal-only service behind an internal load balancer. |

The reports service has no public address. Its load balancer accepts traffic only from the Lambda security group.

## 4. Live updates on Lambda: API Gateway WebSocket plus DynamoDB (built)

A Lambda cannot hold a WebSocket open. So the live layer works like this:

1. The browser connects to an API Gateway **WebSocket API** and speaks the standard `graphql-ws` protocol. The React app therefore uses the same `graphql-ws` client locally (native server) and on AWS.
2. Lambdas handle three routes: `$connect`, `$default` (all messages) and `$disconnect`.
3. Connections and subscriptions are stored in one **DynamoDB** table, with a time-to-live so abandoned rows disappear. A sparse index on `topic` answers "who is subscribed to stock updates" in a single query.
4. After a checkout or restock commits, the publisher looks up the subscribers, runs **each browser's own selection set** against the event, and sends the result through the API Gateway Management API. A browser that asked for `stock` gets only `stock`.
5. If API Gateway answers 410 Gone, the connection is deleted from DynamoDB.

Publishing happens only after the database commit, so no screen can show a stock number that a rollback would then undo.

**Details worth knowing**

- The admin token cannot be sent as a header on a browser WebSocket. It travels in the `connection_init` message, never in the URL (URLs end up in access logs). The admin-only `orderPlaced` subscription is refused for any connection without a valid token.
- API Gateway must answer `$connect` with the header `Sec-WebSocket-Protocol: graphql-transport-ws`, or the `graphql-ws` client closes the socket immediately.
- Connections close after 2 hours (an API Gateway limit); the `graphql-ws` client reconnects on its own.
- Fan-out is capped at 50 sends at a time per publish so one big event stays inside Lambda limits.

**Limits of this design:** there is no message ordering guarantee across Lambdas, no replay of events missed while disconnected (the browser refetches on reconnect), and the fan-out cost grows with the number of subscribers.

**The managed alternative is AWS AppSync.** It handles connections, fan-out and authorization for you, and it is a good choice for production. We did not pick it here because it brings its own resolver and schema model. That would have forced a second GraphQL implementation next to our shared core, which breaks the "one codebase, two runtimes" idea this project is built to show.

## 5. Network design: one NAT Gateway, no execute-api endpoint

The Lambdas run inside the VPC to reach the database through RDS Proxy. They also need to reach three public AWS services: the API Gateway Management API (to push WebSocket messages), Secrets Manager and SNS.

- **One NAT Gateway** gives them that access. It sits in a single availability zone, which is a cost choice: a NAT Gateway costs about the same as the rest of the compute combined. The trade-off is that a failure of that zone cuts outbound access for Lambdas. Production would use one NAT Gateway per zone.
- **Free gateway endpoints** for S3 and DynamoDB keep that traffic off the NAT.
- **No `execute-api` interface endpoint with private DNS.** That endpoint would take over the DNS name of _every_ API Gateway API in the VPC, including the public WebSocket management endpoint, and pushes would stop working. This is easy to get wrong, so it is called out here on purpose.

## 6. Single-AZ database

The database runs in one availability zone to keep cost low for the assessment. Multi-AZ is a Terraform variable. Production would turn it on (a standby in a second zone and automatic failover), and would consider Aurora Serverless v2 for faster scaling and read replicas. A plain RDS read replica does not scale itself, which is why replicas are an optional variable that is off by default.

## 7. Terraform for the base, Serverless Framework for the functions

- **Terraform** owns long-lived infrastructure: network, database, proxy, Fargate service, DynamoDB table, CDN, monitoring, IAM. It writes the values the functions need (subnet ids, security group ids, secret ARNs, internal load balancer address) into **SSM Parameter Store** under `/orbit-digital/<stage>/`.
- **Serverless Framework** owns the Lambda functions, API Gateway and per-function IAM roles, and reads those values with `${ssm:...}`.

This keeps fast-changing code deploys separate from slow-changing infrastructure, and it is the split many teams use in practice.

**Canary deployments: plain CloudFormation, no plugin.** The popular `serverless-plugin-canary-deployments` was last published in 2022 and declares support only for old Serverless versions; the newest fork (2025) declares version 3 or later and says nothing about version 4. We did not build the rollback story on a plugin we cannot trust. `serverless.yml` declares the Lambda version, the `live` alias with a `CodeDeployLambdaAliasUpdate` policy, the CodeDeploy application and deployment group (10 percent for 5 minutes in prod, two alarms that roll it back), and points the HTTP API at the alias. It is more lines, but every piece is supported CloudFormation.

**Serverless Framework v4 needs authentication** for every command, including `serverless package`, and in CI (`SERVERLESS_ACCESS_KEY` as a GitHub secret, see `docs/deploy.md`). Because of that, `serverless.yml` could not be packaged by the author without an account; it has been checked as YAML and by review only.

## 8. Money as integer paise, and a 64-bit `Paise` scalar

Floating point cannot hold money exactly. Prices and totals are whole paise. GraphQL's `Int` is limited to about 2.1 billion, and the sum of revenue for the whole sale can pass that (the catalogue alone can reach about 5.5 billion paise), so the three aggregate revenue fields use a `Paise` scalar: a 64-bit integer sent as a decimal string. Per-item and per-order amounts stay as ordinary `Int`.

## 9. Tooling choices

- **Node.js 24** on Lambda and in containers. Node 22 on Lambda is scheduled to be deprecated on 30 April 2027; Node 24 on 30 April 2028.
- **TypeScript 6.0**, not 7. TypeScript 7 (the native rewrite) is current, but `typescript-eslint` does not yet support it, and type-aware linting matters more here than compile speed.
- **graphql 16.x**, not 17. Apollo Server 5 declares `graphql ^16.11` as a peer dependency. Two copies of `graphql` in one app cause hard-to-read runtime errors, so a root `overrides` entry forces exactly one.
- **Apollo Server 5** with `@as-integrations/aws-lambda`. Apollo Server 4 reached end of life in January 2026 and `apollo-server-lambda` is deprecated.
- **node-pg-migrate with plain SQL files.** SQL migrations are easy to review and need no extra build step in the migrate Lambda.
- **Fargate server written on plain Node HTTP** using Apollo's `executeHTTPGraphQLRequest`. It lets `/health` and the `graphql-ws` WebSocket share one port with no web framework to maintain.

## 10. Smaller decisions

- **Prices outside the sale window.** `currentPrice` is the MRP and `discountPercent` is 0. Checkout is refused with `SALE_NOT_LIVE`. The sale price is still exposed as `salePrice`, so the UI can show a teaser.
- **The countdown uses server time.** The sale query returns `serverTime`, and the browser works from that offset. A wrong clock on a shopper's phone cannot show "Sale ended" during a live sale.
- **Server caps on page sizes** (stock history at 200 rows) so a client cannot ask for a whole table.
- **Errors are masked in production.** Clients see a code and a safe message. Stack traces, SQL and table names go to the logs only.
- **Query-limit rejections return HTTP 400**, not 500, so abusive queries do not trigger the server-error alarms.
- **Frontend release switching.** Each build uploads its hashed files under `releases/<git-sha>/` and they are never overwritten. A release is switched on by copying that build's `index.html` to the bucket root and invalidating only `/index.html`. Rolling back is copying the previous `index.html` back, which takes seconds. Changing the CloudFront origin path would take minutes to propagate, the opposite of what you want when a smoke test just failed.

## What I would do in real production

1. **Real identity.** Amazon Cognito (or similar) for shoppers and staff, with roles, instead of a shared admin token and email-as-identity.
2. **Real payments.** A payment provider (Razorpay or Stripe) with webhooks as plain REST endpoints, and an order state machine (pending, paid, failed, refunded).
3. **Multi-AZ everywhere.** Multi-AZ database, one NAT Gateway per zone, at least two Fargate tasks across zones.
4. **Aurora Serverless v2** for the database, with read replicas serving the reports so analytics never compete with checkout.
5. **A waiting room** (virtual queue) in front of checkout for doorbuster launches, so demand is smoothed before it reaches the database.
6. **Persisted queries over GET** with CDN caching for the public product list.
7. **AWS WAF** with rate rules and bot control switched on, plus CAPTCHA on checkout for flagged traffic.
8. **Secret rotation handled end to end**: an EventBridge rule on the RDS rotation event that restarts the reports tasks, so no container keeps an old password.
9. **Distributed tracing** (for example AWS X-Ray or OpenTelemetry) across Lambda, Fargate and the database.
10. **Load testing in a staging copy of production** on a schedule, with the capacity numbers kept in version control.
11. **Event replay for live updates** (a short stream of recent events) so a reconnecting browser catches up instead of refetching everything.
12. **Order and stock events on a queue** (SQS or EventBridge) so downstream systems (fulfilment, email, analytics) can react without coupling to checkout.

## Where this build differs from the brief, and why

| The brief asked for                                                     | What was built                                                                              | Why                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Switch the CloudFront origin path to roll the frontend forward and back | Copy a release's `index.html` to the bucket root and invalidate only that file              | Changing a distribution takes minutes to propagate. Copying one file takes seconds, which matters most during a rollback.                                                                                                       |
| ECS task on ARM64 if possible                                           | x86_64                                                                                      | The GitHub hosted runners used for the image build are x86, and building ARM images there needs emulation, which is slow and flaky. Switching is one line in the task definition (`cpu_architecture`) plus an ARM build runner. |
| A deploy role restricted to `main` / a `production` environment         | Roles trusted per GitHub Environment (`dev`, `prod`), with `prod` behind required reviewers | Two stages need two roles. The environment claim is stronger than a branch claim: it also carries the approval gate.                                                                                                            |
| One production stage                                                    | `dev` deploys on every push, `prod` by hand with approval                                   | A place to test, and to practise rollback, without touching production.                                                                                                                                                         |
| Lambda reserved concurrency and the database sized for the demo         | The same, with the arithmetic in `docs/scaling.md`                                          |                                                                                                                                                                                                                                 |
