# Demo video script (8 to 12 minutes)

A shot-by-shot plan for a Loom recording. Times are targets. Have everything open before you press record.

## Before recording

- The `dev` stage is deployed and the sale is **live** (set the window in the war room).
- Run **Reset demo** so stock is full.
- Window A: the shop, on a product page of a doorbuster with low stock (for example HomeEcho).
- Window B: the admin war room, unlocked.
- A terminal in the repository, with the load test command ready (see `docs/loadtest.md`), using `INTENSITY=small`.
- The CloudWatch dashboard, refreshing every 10 seconds.
- GitHub: the Actions tab, and a branch with a deliberately broken commit (for example `/health` returning 500) ready to merge.
- `docs/architecture.md` open on the diagram.

## 1. The problem (0:00 to 0:45)

"On Black Friday thousands of people try to buy the same few items in the same second. A normal shop accepts more orders than it has stock, and then has to cancel them. Orbit Digital guarantees that never happens, shows live stock to everyone, and gives the operations team a war room. Let me show you how it is built, then try to break it."

## 2. Architecture (0:45 to 2:30)

Show the Mermaid diagram.

- "The public API is GraphQL on Lambda behind API Gateway: short, bursty requests, exactly Lambda's strength."
- "Live updates use the API Gateway WebSocket API with DynamoDB, speaking the standard graphql-ws protocol."
- "Reports are heavier, so they run on Fargate behind an internal load balancer that only Lambda can reach."
- "Everything reaches PostgreSQL through RDS Proxy, so a Lambda spike cannot exhaust connections."
- "The key idea: the GraphQL code is written once in packages/core. Lambda and Fargate run the same schema and resolvers. Which runtime serves which module is a setting, not a code change." Show `buildSchema` and `MODULES=reports`.

## 3. The shop and live stock (2:30 to 4:00)

- Window A: show the home page, the countdown, the doorbuster rail with "% claimed", prices in rupees with MRP struck through.
- Put Window A and Window B side by side.
- Buy the item in Window A. "Watch the war room": the order appears in the feed, the stock board drops, the KPI tiles move. No refresh.
- Buy it again with the same email: "Limit is 1 per customer" for a doorbuster.
- Mention: "That limit and the stock check happen inside one database transaction."

## 4. Zero overselling, under load (4:00 to 6:30)

- Show the one SQL statement in `packages/core/src/services/checkout.ts`: `UPDATE ... WHERE stock >= qty RETURNING stock`. "Zero rows updated means that line fails. There is no gap between checking and taking."
- Start the load test. While it runs:
  - Window A: stock numbers falling live, then SOLD OUT.
  - Dashboard: orders per minute, Lambda concurrency rising, database connections flat, checkout p95 low.
- When it finishes, read out the summary: "590 units, 590 orders, thousands rejected, oversoldUnits equals 0."
- Window B, Reports page: the green "0 oversold" badge, sell-through and time to sell out. "That number is computed by the Fargate service from independent evidence, and a Lambda also checks it every minute with an alarm on it."

## 5. Scaling and alarms (6:30 to 7:45)

- Dashboard: point at the panels that moved.
- Alarms list: "Errors, latency, throttles, database health, and a critical alarm if oversold ever goes above zero. They email the team."
- "Lambda reserved concurrency is a deliberate ceiling to protect the database. Fargate scales on CPU and requests. Before a known sale we can pre-warm both on a schedule."
- Show the low-stock email in the inbox, if one arrived.

## 6. CI/CD and automatic rollback (7:45 to 10:30)

- Show `.github/workflows/deploy.yml` briefly: "OIDC, no AWS keys stored. Terraform, migrations through a Lambda inside the VPC, Fargate, then Lambda with a CodeDeploy canary, then the storefront, with smoke tests that include a real checkout."
- Merge the broken commit. While it runs (or show a recording of a previous run):
  - The API smoke test fails on `/health`.
  - The "Roll back all layers" step runs: the Lambda alias, the ECS service and the website go back to the previous versions.
  - The job summary shows the previous versions.
- Window A still works throughout: "Shoppers never saw the broken release."
- Mention the manual Rollback workflow and the canary: "If errors or latency rise during the 10 percent canary, CodeDeploy moves traffic back on its own."

## 7. Wrap up (10:30 to 11:30)

- Security in one breath: private subnets, security groups that only trust each other, secrets in Secrets Manager, least-privilege role per function, GraphQL depth and cost limits, introspection off.
- "What I would add for real production: Cognito, real payments, Multi-AZ, Aurora Serverless, a waiting room for the biggest launches."
- Point to the README checklist mapping all 29 features to the code.
