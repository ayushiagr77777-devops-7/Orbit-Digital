# CI/CD

Three GitHub Actions workflows live in `.github/workflows/`. None has been run by the author, because that needs your GitHub repository and AWS account. They pass `actionlint`, and the shell scripts pass `shellcheck`.

## The pipeline

```mermaid
flowchart TD
  PR[Pull request] --> CI
  PUSH[Push to main] --> CI
  subgraph CI[ci.yml]
    F[Path filters] --> Q[Lint, types,<br/>unit + component tests,<br/>200-shopper concurrency test,<br/>builds, npm audit]
    F --> IMG[Docker image build]
    F --> TF[terraform fmt + validate]
    TF --> PLAN[terraform plan<br/>pull requests only, read-only role]
  end
  CI -->|push to main, or manual run| INFRA
  subgraph DEPLOY[deploy.yml]
    INFRA[1. terraform apply] --> MIG[2. migrate Lambda]
    MIG --> ECS[3. Build, push image,<br/>roll out ECS, wait for stable]
    ECS --> SLS[4. serverless deploy<br/>CodeDeploy canary]
    SLS --> SMOKE1[5. API smoke test]
    SMOKE1 --> WEB[6. Build storefront,<br/>publish release, switch index.html]
    WEB --> SMOKE2[7. Full smoke test]
    SMOKE2 --> SUM[Job summary]
    MIG -. failure .-> RB[Roll back all layers]
    ECS -. failure .-> RB
    SLS -. failure .-> RB
    SMOKE1 -. failure .-> RB
    SMOKE2 -. failure .-> RB
    RB --> SUM
  end
```

## ci.yml: checks

Runs on every pull request and every push to `main`, and as the first stage of every deploy.

| Job       | What it does                                                                                                                                                                                                                                                                                                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| changes   | Path filters. A change only under `infra/` skips the app tests, and a change only under `apps/` skips Terraform. A deploy always runs everything.                                                                                                                                                                                                                                      |
| quality   | `npm ci`, ESLint, TypeScript, all unit, integration and component tests (a real PostgreSQL runs as a service container). Then the **concurrency test** on its own line: stock 10, 200 simultaneous checkouts, exactly 10 succeed, 190 are rejected, stock ends at 0. Then builds the Fargate bundle, the Lambda bundle and the frontend, and runs `npm audit` on shipped dependencies. |
| image     | Builds the reports Docker image without pushing it, and checks that it refuses to start without configuration.                                                                                                                                                                                                                                                                         |
| terraform | `terraform fmt -check`, `init -backend=false`, `validate`.                                                                                                                                                                                                                                                                                                                             |
| plan      | Pull requests only: `terraform plan` with the read-only plan role. Skipped until you set `AWS_PLAN_ROLE_ARN`.                                                                                                                                                                                                                                                                          |

## deploy.yml: shipping

A push to `main` deploys `dev`. Production runs only when started by hand and approved by a reviewer on the `prod` GitHub Environment. A concurrency group makes sure two deploys of the same stage never overlap, and a running deploy is never cancelled halfway.

| Step               | What happens                                                                                                                                                                                                                                                           | Script                              |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 1. Infrastructure  | `terraform plan` then `apply` of exactly that plan, with the Terraform role.                                                                                                                                                                                           | inline                              |
| 2. Migrations      | Updates only the `migrate` function's code, then invokes it inside the VPC. Runs **before** new code goes live, so migrations must only add things. On the very first deploy the function does not exist yet, so it runs after step 4.                                 | `scripts/ci/migrate.sh`             |
| 3. Reports service | Builds the image, tags it with the git commit (ECR tags are immutable), pushes, registers a new task definition, updates the service and waits until it is stable. Remembers the previous task definition.                                                             | `scripts/ci/deploy-ecs.sh`          |
| 4. GraphQL API     | Remembers which version the `live` alias points at, then `serverless deploy`. CloudFormation waits while CodeDeploy shifts traffic (prod: 10 percent for 5 minutes, then all). If the error or latency alarm fires, CodeDeploy moves traffic back and this step fails. | `scripts/ci/deploy-lambda.sh`       |
| 5. API smoke test  | Health; products; admin data refused without a token; introspection off; a **real checkout** of the hidden `TEST-SMOKE` product; `saleSummary` with the admin token shows `oversoldUnits = 0` (this also proves Lambda can reach Fargate).                             | `scripts/ci/smoke.sh`               |
| 6. Storefront      | Builds the React app with this stage's API addresses, uploads it under `releases/<commit>/`, copies its `index.html` to the bucket root and invalidates only `/index.html`. Remembers the previous release.                                                            | `scripts/ci/release-frontend.sh`    |
| 7. Full smoke test | Step 5 again plus: the website returns 200 and its script file exists.                                                                                                                                                                                                 | `scripts/ci/smoke.sh`               |
| On failure         | Points the Lambda alias, the ECS service and the website back at what was live before, then fails the workflow.                                                                                                                                                        | `scripts/ci/rollback-on-failure.sh` |
| Always             | Writes a deployment summary (stage, commit, addresses, previous versions) to the job summary page.                                                                                                                                                                     | `scripts/ci/summary.sh`             |

The admin token used in smoke tests is read from Secrets Manager inside the job and masked, so it never appears in logs.

## rollback.yml: going back by hand

Start it from the Actions tab with a stage, a full commit SHA and which parts to roll back. See `docs/monitoring-rollback.md`.

## What GitHub needs

Set up once, as described in `docs/deploy.md`:

| Kind     | Name                                                                                            | Where                            |
| -------- | ----------------------------------------------------------------------------------------------- | -------------------------------- |
| Variable | `AWS_REGION`, `AWS_DEPLOY_ROLE_ARN`, `AWS_TERRAFORM_ROLE_ARN`, `ALERT_EMAIL`, `TF_STATE_BUCKET` | each environment (`dev`, `prod`) |
| Secret   | `SERVERLESS_ACCESS_KEY`                                                                         | each environment                 |
| Variable | `AWS_PLAN_ROLE_ARN`, `AWS_REGION`, `TF_STATE_BUCKET`                                            | repository                       |

No AWS access keys anywhere. See `docs/security-iam.md` for how OIDC works and what each role may do.

## Version pinning

Actions are pinned to exact release tags (for example `actions/checkout@v7.0.1`). Terraform is pinned to 1.17.3, Node comes from `.nvmrc`, and Serverless Framework is a pinned dev dependency (4.48.0). Pinning actions to full commit hashes is stricter and is the next step for a real company.
