# Database

Orbit Digital uses PostgreSQL. This page explains the tables, how overselling is prevented, how migrations work, and how the database is protected.

## Why PostgreSQL

The hard part of this app is correctness under concurrency: many shoppers changing the same stock number at the same moment. PostgreSQL gives us real transactions, row locks and constraints, which are exactly the tools for that. Orders, stock and an audit trail also fit a relational model naturally.

## Money is stored as whole paise

Every price is an integer number of paise (1 rupee = 100 paise). Floating point numbers cannot represent money exactly (0.1 + 0.2 is not 0.3), and a rounding error on an order total is a bug nobody wants. ₹54,999 is stored as `5499900`. The browser formats it as `₹54,999` using Indian digit grouping.

Per-item and per-order amounts fit in a normal 32-bit integer. Sums over the whole sale can pass 2.1 billion paise (₹2.1 crore), so the report fields use a `Paise` type that is a 64-bit integer sent as a text string.

## Tables

| Table                     | What it holds                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `sales`                   | The sale window (start, end) and which sale is active. A unique index allows only one active sale.          |
| `products`                | The catalogue, current `stock`, `starting_stock`, low-stock threshold, per-customer limit, doorbuster flag. |
| `orders`                  | One row per confirmed order, with the customer email and a unique `idempotency_key`.                        |
| `order_lines`             | The products in each order, with the price paid and the MRP at the time.                                    |
| `customer_product_totals` | How many units each customer has bought of each product, used for the per-customer limit.                   |
| `stock_events`            | The audit trail. Every stock change (SALE, RESTOCK, ADJUSTMENT) with the stock level after it.              |

`products.is_test_product` marks a hidden item used by deployment smoke tests. `orders.is_test_order` marks orders that contain it. Test items and orders never appear in the shop, the live feed or any report.

## How overselling is prevented, in plain words

Imagine one phone left and two shoppers pressing "Place order" at the same instant. A careless program does this:

1. Shopper A asks: is there stock? Yes, 1.
2. Shopper B asks: is there stock? Yes, 1.
3. A takes the phone. Stock is now 0.
4. B takes the phone. Stock is now minus 1. **Oversold.**

The gap between "check" and "take" is the bug. Orbit Digital removes the gap by doing both in one statement:

```sql
UPDATE products
   SET stock = stock - 1
 WHERE id = $1 AND stock >= 1
RETURNING stock;
```

PostgreSQL locks the row while it runs this. When A and B arrive together, one goes first and gets a row back. The other waits, then re-checks `stock >= 1` against the new value of 0, finds no match, and gets zero rows. Zero rows means "not enough stock", and that shopper is told the item is sold out. No gap, no oversell.

Three more layers sit behind this:

1. **A database rule.** The column has `CHECK (stock >= 0)`. Even if a future code change had a bug, the database itself refuses to store a negative number.
2. **All-or-nothing transactions.** A cart can have up to 5 lines. Everything happens inside one transaction. If any line fails, the whole transaction is rolled back, so the shopper never gets half an order and no stock is lost.
3. **Consistent lock order.** Lines are processed sorted by product id. If two carts contain the same two products in opposite order, both still lock them in the same order, so they queue up instead of waiting on each other forever (a deadlock).

### Proof

The test `packages/core/test/integration/concurrency.test.ts` sets stock to 10 and fires 200 checkouts at the same time. It checks that exactly 10 succeed, 190 are rejected, final stock is 0, and the audit trail reads 9, 8, 7 ... 0.

The `oversoldUnits` number shown in the Reports screen is calculated from independent evidence, not from a counter the checkout code updates. For each product it adds the starting stock to every unit ever restocked, subtracts that from the units sold, and counts any stock event with a negative level. If the guarantee ever broke, this number would show it. It is always 0.

## The per-customer limit

Each product has `max_per_customer` (2 normally, 1 for doorbusters). The row for a customer and product in `customer_product_totals` is updated with one atomic statement that only adds units if the new total stays within the limit. A bot sending 30 requests at once still gets exactly one through (tested). Emails are lower-cased and trimmed before use, so `Asha@Example.com` and `asha@example.com` count as the same person.

This is a speed bump against casual abuse, not identity verification. A person with many email addresses can still buy more. Real protection would need accounts and verified phone numbers.

## Duplicate-order protection

The shop sends a unique `idempotencyKey` with each checkout attempt. If the network drops and the browser retries, or a shopper double-clicks, the same key arrives twice.

The first step of a checkout is to claim the key with `INSERT ... ON CONFLICT DO NOTHING`. A second request with the same key waits for the first to finish, then gets back the first order instead of creating another one. Twenty simultaneous requests with one key create exactly one order (tested).

**One limit to know about.** If a checkout is rejected, the whole transaction rolls back, and the claimed key is released with it. So the key protects _confirmed_ orders from being duplicated. A _rejected_ attempt can safely be tried again, which is the behaviour a shopper wants.

## Smart low-stock alert

An alert fires only for the order that moves stock from above the threshold to at or below it. The next order, with stock already below the threshold, does not alert again. Without this, a busy product would send an email on every sale.

## Migrations

Migrations are plain SQL files in `packages/core/migrations/`, applied in order by `node-pg-migrate`. Each file has an `Up Migration` part and a `Down Migration` part. The tool records what has been applied in a table called `pgmigrations`, so running it twice does nothing the second time.

**Expand and contract.** During a deployment, the old and new versions of the code run side by side for a short time. A migration must therefore work with both. The rule is: a release only _adds_ things (new tables, new nullable columns). Removing or renaming something happens in a later release, after no running code uses the old shape. This is also what makes rollback safe: rolling the code back never meets a database it does not understand.

**Running them.**

- Locally, `docker compose up` runs migrations and the seed in a one-shot container.
- In AWS, a `migrate` Lambda inside the VPC runs them (`apps/lambda-api/src/jobs.ts`), and the pipeline invokes it before the new code goes live. GitHub's build machines cannot reach a private database, so the Lambda is the way in.

**The seed** loads the 19 products, one hidden smoke-test product with a fixed id (used by the deploy smoke test, never listed or counted in reports) and the sale. It is safe to run again: it updates names, descriptions and prices but never touches `stock`, so re-running it during a live sale cannot undo real orders. To put stock back to the starting numbers, an admin uses the Reset demo button (`resetDemo`), which also clears orders and the audit trail. That is for demos only.

## Connection handling and RDS Proxy

PostgreSQL has a limited number of connections, and each one costs memory. On Black Friday, Lambda can start hundreds of copies at once, and each copy opens its own connections. Without protection the database would run out of connections and refuse new ones, which looks like an outage.

In AWS, all application traffic goes through **RDS Proxy**. The proxy keeps a small pool of real connections to the database and shares them between the many short-lived Lambda connections. The database sees a calm, steady number of connections even during a spike.

One detail worth knowing: inside a transaction, the proxy has to keep one database connection reserved for that caller until the transaction ends (this is called pinning). Checkout runs in a transaction, so connection reuse is lower than the proxy's headline numbers suggest. It still protects the database from connection storms, and `docs/scaling.md` shows how the Lambda reserved concurrency limit is sized against the database connection limit.

Each Lambda container keeps a pool of at most 2 connections and each Fargate task at most 5 (`DB_POOL_MAX`; locally the default is 10). If the database drops an idle connection (for example during a failover), the pool logs a warning, discards it and opens a new one on the next query instead of crashing the process.

## Backups and recovery

- Automated backups are kept for 7 days, with point-in-time recovery to any second in that window.
- Restoring creates a new database instance from a backup. It is the last resort for a bad migration, because the normal rollback path is expand and contract.
- Deletion protection is a Terraform variable. Turn it on for anything you cannot afford to lose.

## Database security

- The database sits in private subnets, is not publicly accessible, and accepts connections only from the RDS Proxy security group.
- The proxy accepts connections only from the Lambda and Fargate security groups.
- Storage is encrypted. The proxy requires TLS.
- The master password is created and rotated by AWS Secrets Manager. It never appears in code, Terraform variables or logs.
- Application code only ever uses parameterised queries (`$1`, `$2` ...), never string-built SQL.

- In AWS, `DB_SSL=require` turns on TLS **with full certificate verification**. Every connection goes through RDS Proxy, whose certificate is issued by Amazon's public certificate authority, which Node already trusts. No certificate bundle is needed.
- Known limit: RDS rotates the master password every 7 days. Running containers keep the password they started with. See `docs/security-iam.md` for the production fix.
