# Security and IAM

## IAM roles, and why each one exists

Every role trusts exactly one AWS service (or GitHub, through OIDC) and has only the permissions its code uses. All are in Terraform.

### Lambda functions: one role per function

`infra/terraform/modules/lambda_support/main.tf` builds the roles from a small table, so it is easy to read who may do what. Every role also has `AWSLambdaVPCAccessExecutionRole` (write logs, create the network interfaces a VPC function needs).

| Function                                 | Extra permissions                                                                                                                                                          | Why                                                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `graphql`                                | read the DB secret and the admin token secret; DynamoDB read, write and query on the connections table; `sns:Publish` on the alerts topic; `execute-api:ManageConnections` | Runs checkout, checks admin tokens, publishes live updates, sends low-stock emails.                    |
| `health`                                 | none                                                                                                                                                                       | Answers `/health` without touching anything.                                                           |
| `wsConnect`, `wsDefault`, `wsDisconnect` | both secrets; DynamoDB on the connections table; `execute-api:ManageConnections`                                                                                           | Store connections and subscriptions, check the admin token in `connection_init`, reply to the browser. |
| `migrate`                                | read the DB secret                                                                                                                                                         | Runs migrations.                                                                                       |
| `oversellCheck`                          | read the DB secret                                                                                                                                                         | Reads the database once a minute.                                                                      |

`execute-api:ManageConnections` is limited to this stage's `POST` and `DELETE` on `@connections`. The API id is not known when Terraform runs (Serverless Framework creates the API later), so the id part is a wildcard.

### ECS: two separate roles

| Role                | Used by                           | Permissions                                                                              |
| ------------------- | --------------------------------- | ---------------------------------------------------------------------------------------- |
| Task execution role | ECS itself, before the app starts | Pull the image from ECR, write logs, read the two secrets it injects into the container. |
| Task role           | The reports app                   | **None.** The app only reads the database, and its credentials were injected at start.   |

Secrets reach the container through the task definition `secrets` block. They are never in the task definition text, in Terraform state or on the console screen.

### Other service roles

| Role                                           | Why                                                                                    |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| RDS Proxy role                                 | Lets the proxy read the database secret, so it can log in on the application's behalf. |
| CodeDeploy role (`AWSCodeDeployRoleForLambda`) | Lets CodeDeploy move the `live` alias between Lambda versions during a canary.         |

### GitHub roles (OIDC, no stored keys)

| Role                                     | Trusted when                                                      | Can do                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `orbit-digital-<stage>-github-deploy`    | A job of your repository runs in the GitHub Environment `<stage>` | Push to the one ECR repository, update the one ECS service, deploy the one CloudFormation stack `orbit-digital-api-<stage>` and its functions, write the website bucket, invalidate CloudFront, read SSM parameters under `/orbit-digital/<stage>/`, read the admin token for smoke tests. |
| `orbit-digital-<stage>-github-terraform` | Same as above                                                     | `terraform apply`. PowerUserAccess plus IAM only on names starting with `orbit-digital-`. It cannot create admin users or touch other IAM roles.                                                                                                                                           |
| `orbit-digital-<stage>-github-plan`      | A pull request job of your repository                             | `ReadOnlyAccess`, read the state bucket. Changes nothing.                                                                                                                                                                                                                                  |

How OIDC works in one paragraph: when a job starts, GitHub signs a short token that says "this is repository X, environment Y". AWS checks the signature, checks the claim matches the role's trust rule, and returns credentials that expire within an hour. There is nothing to leak or rotate. Pull requests from forks get no token at all.

A few actions cannot be limited to one resource by AWS: `ecr:GetAuthorizationToken`, ECS task definition registration, and CodeDeploy. These are marked in the Terraform code.

## Network isolation

```
Internet
  |
  +-- CloudFront ............ public (static files only)
  +-- API Gateway ........... public (HTTP API and WebSocket API)
  |
VPC
  public subnets ............ NAT gateway only, nothing else
  app subnets (private) ..... Lambda, Fargate tasks, internal ALB
  data subnets (private) .... RDS, RDS Proxy, no route to the internet at all
```

Security groups refer to each other instead of IP ranges:

| Security group   | Accepts                 | From                   |
| ---------------- | ----------------------- | ---------------------- |
| `lambda`         | nothing (outbound only) |                        |
| `alb` (internal) | port 80                 | `lambda` only          |
| `fargate`        | port 4000               | `alb` only             |
| `proxy`          | port 5432               | `lambda` and `fargate` |
| `db`             | port 5432               | `proxy` only           |

So the database can only be reached through the proxy, the proxy only from the application, and the reports service only through its load balancer from the Lambda functions.

The NAT gateway exists because Lambda needs to call public AWS endpoints: Secrets Manager, SNS and above all the API Gateway Management API that pushes WebSocket messages. There is deliberately no private `execute-api` endpoint: with private DNS it would capture that public management address and live updates would stop. S3 and DynamoDB use free gateway endpoints instead of NAT.

## Secrets

| Secret            | Where it lives                                                                                       | Who reads it                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Database password | Created and kept by RDS in Secrets Manager (`manage_master_user_password`). Terraform never sees it. | RDS Proxy; Lambda at runtime (cached per container); ECS injects it into the reports container.     |
| Admin token       | Generated by Terraform, stored in Secrets Manager.                                                   | Lambda at runtime; ECS injects it; the pipeline reads it only for smoke tests and masks it in logs. |

Non-secret settings (subnet ids, addresses, names) live in SSM Parameter Store under `/orbit-digital/<stage>/`.

Nothing secret is in the repository: no keys, no passwords, no account ids. `.env.example` holds only local throwaway values.

Known limits:

- Terraform keeps the generated admin token in its state, which is why the state bucket is private, encrypted and versioned.
- RDS rotates the database password every 7 days by default. A container keeps the password it started with. Lambda containers are recycled often enough. For the long-running reports tasks, the production fix is an EventBridge rule on the rotation event that forces a new ECS deployment. It is not built here.

## Encryption

- In transit: HTTPS only at CloudFront (HTTP is redirected), HTTPS and WSS at API Gateway, TLS to RDS Proxy with **full certificate verification**. The proxy's certificate comes from Amazon's public certificate authority, which Node trusts by default. The internal ALB uses plain HTTP inside the VPC and only admits the Lambda security group. Adding TLS there would need a private domain and certificate.
- At rest: RDS storage, S3 buckets, DynamoDB, SNS and Secrets Manager are all encrypted.

## The browser side

CloudFront adds these headers to every response:

- `Strict-Transport-Security`: always use HTTPS, for a year.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
- `Content-Security-Policy`: scripts only from this site, and network calls only to API Gateway in this region (`https://` and `wss://`).

CORS on the API only allows the website's own address.

## Admin access

Admin queries, mutations and the `orderPlaced` subscription need the admin token.

- HTTP: the `x-admin-token` header, compared in constant time.
- WebSocket: browsers cannot set headers on a WebSocket, so the token goes in the `connection_init` message. It is never put in a URL, because URLs end up in access logs.
- The admin console keeps the token in memory only. A page reload forgets it.

The production upgrade is Amazon Cognito with staff accounts and roles.

## GraphQL hardening

| Protection                     | Setting           | Why                                                                                           |
| ------------------------------ | ----------------- | --------------------------------------------------------------------------------------------- |
| Depth limit                    | 8 levels          | Stops deeply nested queries that multiply work.                                               |
| Cost limit                     | 3000              | Stops wide, expensive queries.                                                                |
| Token limit                    | 1500              | Stops huge query documents before parsing work grows.                                         |
| Alias limit                    | 15                | Stops one request asking the same field hundreds of times.                                    |
| Directive limit                | 10                | Same idea for directives.                                                                     |
| Field suggestions              | off in production | Error messages do not leak the schema.                                                        |
| Introspection and landing page | off in production | The schema is not handed to scanners.                                                         |
| Error masking                  | production        | Clients get a code and a safe message. Stack traces and SQL go to logs only.                  |
| Batched requests               | off               | One operation per request, so limits cannot be bypassed by batching.                          |
| Body size                      | 100 kB (Fargate)  | Large bodies are refused early.                                                               |
| Validation                     | zod               | Checkout input (email, idempotency key, up to 5 lines, quantities) is checked before any SQL. |
| DataLoader                     | per request       | Batches lookups, avoiding the N+1 pattern, and never shares a cache between users.            |

The same limits run on WebSocket `subscribe` messages, not only on HTTP.

## Abuse and bot protection

- Per-customer limits in the database (1 per doorbuster, 2 for other products, per email).
- API Gateway throttling: 1000 requests a second with bursts of 2000 in prod (`serverless.yml`).
- Lambda reserved concurrency (50 in prod) protects the database from runaway scaling.
- Optional AWS WAF with a per-IP rate rule (`enable_waf = true`).
- The production next step is a waiting room in front of checkout for doorbuster launches.
