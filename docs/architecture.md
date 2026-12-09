# Architecture

## The picture

```mermaid
flowchart LR
  subgraph Users
    Shopper[Shopper browser<br/>React app]
    Ops[Ops team browser<br/>admin console]
  end

  subgraph Edge
    CF[CloudFront<br/>HTTPS, security headers,<br/>optional WAF]
    S3[(S3 bucket<br/>private, versioned)]
  end

  subgraph APIs[API Gateway]
    HTTP[HTTP API<br/>POST /graphql, GET /health]
    WS[WebSocket API<br/>graphql-ws protocol]
  end

  subgraph VPC[VPC, private subnets]
    GQL[Lambda graphql<br/>alias live, canary]
    WSL[Lambda wsConnect,<br/>wsDefault, wsDisconnect]
    JOBS[Lambda migrate,<br/>oversellCheck]
    ALB[Internal ALB]
    ECS[ECS Fargate<br/>reports service]
    PROXY[RDS Proxy]
    RDS[(RDS PostgreSQL)]
  end

  DDB[(DynamoDB<br/>connections and<br/>subscriptions)]
  SM[Secrets Manager]
  SSM[SSM Parameter Store]
  CW[CloudWatch<br/>logs, metrics,<br/>alarms, dashboard]
  SNS[SNS alerts<br/>email]
  GH[GitHub Actions<br/>OIDC, no keys]
  ECR[ECR]

  Shopper -->|HTTPS| CF --> S3
  Ops -->|HTTPS| CF
  Shopper -->|HTTPS| HTTP --> GQL
  Ops -->|HTTPS + x-admin-token| HTTP
  Shopper -->|WSS| WS --> WSL
  Ops -->|WSS| WS
  GQL --> PROXY --> RDS
  GQL -->|admin reports| ALB --> ECS --> PROXY
  WSL --> DDB
  GQL -->|after commit: find subscribers| DDB
  GQL -->|push next message| WS
  GQL -->|low stock| SNS
  JOBS --> PROXY
  GQL -.-> SM
  ECS -.-> SM
  GQL -.-> CW
  ECS -.-> CW
  CW -->|alarm| SNS
  GH -->|terraform apply,<br/>serverless deploy| SSM
  GH --> ECR --> ECS
  GH -->|upload release| S3
```

Solid arrows are requests. Dotted arrows are reads of secrets and writes of logs and metrics.

## Who does what

| Part                   | Job                                                                             | Why it runs there                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| CloudFront and S3      | Serves the React app.                                                           | Static files, cached at edge locations close to shoppers in India.                                                   |
| Lambda `graphql`       | Catalogue, sale, checkout, restock, admin actions, and publishing live updates. | Short, bursty requests. Black Friday is exactly the traffic shape Lambda scales for, and it costs nothing when idle. |
| Lambda `ws*`           | Speaks the `graphql-ws` protocol over API Gateway WebSocket.                    | A Lambda cannot hold a socket open, so API Gateway holds it and calls Lambda for each message.                       |
| DynamoDB               | Remembers which browser is subscribed to what.                                  | Fast key lookups, scales on its own, rows expire with TTL.                                                           |
| ECS Fargate `reports`  | The six report features (#16 to #21).                                           | Heavier aggregate SQL. A steady private service with no public address.                                              |
| RDS Proxy              | Shares a few real database connections between many Lambdas.                    | Stops a Lambda burst from exhausting PostgreSQL connections.                                                         |
| RDS PostgreSQL         | The single source of truth: stock, orders, audit trail.                         | Transactions and row locks make zero overselling possible.                                                           |
| Lambda `migrate`       | Applies database migrations from inside the VPC.                                | GitHub runners cannot reach the private database.                                                                    |
| Lambda `oversellCheck` | Every minute publishes `OversoldUnits`.                                         | Lets an alarm prove the guarantee holds, continuously.                                                               |

## One GraphQL codebase, two runtimes

All GraphQL code lives in `packages/core`, split into modules: `catalog`, `sale`, `orders`, `inventory`, `reports`. `buildSchema({ modules })` builds a schema from any set of them.

| Runtime                                                | Modules      | Reports come from                               | Live updates                            |
| ------------------------------------------------------ | ------------ | ----------------------------------------------- | --------------------------------------- |
| Lambda (`apps/lambda-api`)                             | all five     | `RemoteReportsClient`: HTTP to the internal ALB | API Gateway WebSocket + DynamoDB        |
| Fargate in AWS (`apps/fargate-api`, `MODULES=reports`) | reports only | `LocalReportsClient`: SQL in the same process   | not needed                              |
| Fargate locally (`MODULES=all`)                        | all five     | `LocalReportsClient`                            | native `graphql-ws` in the same process |

The same schema and resolvers run in a Lambda or in a container. Which runtime serves which module is a deployment setting, not a code change.

## Request walkthroughs

### 1. Loading the shop

1. The browser asks CloudFront for `/`. CloudFront returns `index.html` (never cached, so a new release shows at once).
2. `index.html` loads its JavaScript from `/releases/<commit>/assets/...`. These files never change, so CloudFront and the browser cache them for a year.
3. The app sends `query Products` and `query CurrentSale` to the HTTP API. The `graphql` Lambda reads them through RDS Proxy. DataLoader batches the lookups.
4. The app opens a WebSocket and subscribes to `stockUpdated` and `saleStatusChanged`. `wsConnect` stores the connection, `wsDefault` stores each subscription in DynamoDB.
5. The countdown uses `serverTime` from the sale query, so a wrong phone clock cannot show the wrong state.

### 2. A checkout

1. The shopper presses "Place order". The app sends `mutation Checkout` with the cart lines, the email and one idempotency key for this attempt.
2. The `graphql` Lambda opens one transaction:
   - Lines are sorted by product id, so two carts with the same products queue up instead of deadlocking.
   - For each line, one statement: `UPDATE products SET stock = stock - qty WHERE id = ... AND stock >= qty RETURNING stock`. Zero rows means that line fails.
   - The per-customer limit is checked and counted in the same transaction.
   - The order row has a unique idempotency key. A repeat of the same key returns the first order.
   - Every stock change is written to `stock_events`.
3. If any line failed, the whole transaction is rolled back and the shopper sees a reason for each failed line. Nothing is charged and no stock moves.
4. After COMMIT (never before), the Lambda publishes `stockUpdated`, `orderPlaced` and, when a product crosses its threshold, `lowStockAlert` plus one SNS email.

### 3. A live stock update

1. The publisher asks DynamoDB: who is subscribed to `STOCK_UPDATED`? (One query on a sparse index.)
2. For each subscriber it runs that browser's own GraphQL selection against the event, so each browser gets exactly the fields it asked for.
3. It sends a `next` message through the API Gateway Management API. If API Gateway answers 410 Gone, the browser has left, and its rows are deleted.
4. The browser writes the new stock into the Apollo cache by product id, so every card, the cart and the war room update together, without a refresh.

### 4. A report

1. The war room sends `query SaleSummary` with the `x-admin-token` header to the HTTP API.
2. The `graphql` Lambda checks the token, then forwards the query to the internal ALB, with a 5 second timeout and one retry.
3. A Fargate task runs the aggregate SQL through RDS Proxy and answers. The ALB only accepts the Lambda security group.
4. `oversoldUnits` is computed from independent evidence (starting stock plus restocks against units sold), so it is a real check, not a copy of the stock column.
