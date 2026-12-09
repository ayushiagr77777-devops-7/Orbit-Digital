# Deploying Orbit Digital to AWS

This guide takes you from an empty AWS account to a running shop. After the first time, every push to `main` deploys by itself.

Nothing in this repository has been deployed by its author. Read each plan before you apply it.

## What you need

| Thing                                         | Why                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------- |
| An AWS account where you can create IAM roles | Everything runs there. Region: Mumbai (`ap-south-1`) by default.    |
| A GitHub repository with this code            | The pipelines run there.                                            |
| Terraform 1.17.3                              | For the first apply from your computer. Later the pipeline runs it. |
| A free serverless.com account                 | Serverless Framework v4 needs an access key, even in CI.            |
| An email address you can read                 | Alarms and low-stock alerts go there.                               |

## One-time setup

### Step 1. Create the Terraform state bucket (AWS Console)

Terraform keeps a record of what it built (the "state") in an S3 bucket. That bucket must exist before Terraform can run, so it is made by hand once.

1. Sign in to the AWS Console and choose the region Asia Pacific (Mumbai) `ap-south-1` at the top right.
2. Open **S3** and choose **Create bucket**.
3. Bucket type: **General purpose**. Name: something unique, for example `orbit-digital-tfstate-<your initials>-<random number>`. Write it down.
4. Object Ownership: **ACLs disabled**.
5. Block Public Access: keep **Block all public access** ticked.
6. Bucket Versioning: **Enable**. If the state is ever damaged, you can go back to an earlier version.
7. Default encryption: **SSE-S3**.
8. Choose **Create bucket**.

Terraform uses native S3 locking (`use_lockfile = true`), so no DynamoDB lock table is needed.

If you prefer Terraform for this too, `infra/terraform/bootstrap/` creates the same bucket.

### Step 2. Get temporary AWS credentials for your computer

The very first apply creates the roles that GitHub will use later, so it has to run from your computer once, with your own access.

1. In the AWS access portal (IAM Identity Center), open your account and choose **Access keys** next to an administrator permission set.
2. Copy the block shown under "Set AWS environment variables" and paste it into your terminal. It sets `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and `AWS_SESSION_TOKEN` for that terminal only. They expire after a few hours, which is what you want.

Never put these values in a file in the repository.

### Step 3. First Terraform apply (from your computer)

```
cd infra/terraform
cp envs/backend-dev.hcl.example envs/backend-dev.hcl
```

- `cd` moves into the Terraform folder.
- `cp` copies the example backend settings. Open `envs/backend-dev.hcl` and put your bucket name in `bucket`. This file is ignored by git.

```
terraform init -backend-config=envs/backend-dev.hcl
```

- `init` downloads the pinned AWS provider and connects to the state bucket.
- `-backend-config` passes the bucket settings from that file, so they are not written into the code.

```
terraform plan -var-file=envs/dev.tfvars -var alert_email=you@example.com -var github_repo=your-user/your-repo -var state_bucket=your-bucket-name -out=tfplan
```

- `plan` works out what would be created and shows it. Nothing changes yet.
- `-var-file` loads the settings for the `dev` stage.
- `-var name=value` sets one value. These three are kept out of the files because they are personal.
- `-out=tfplan` saves this exact plan, so the apply does precisely what you just read.

Read the plan. Then:

```
terraform apply tfplan
```

- `apply` builds what the saved plan lists. It takes about 15 minutes (the database and RDS Proxy are the slow parts).

At the end Terraform prints outputs. Keep these four: `github_deploy_role_arn`, `github_terraform_role_arn`, `github_plan_role_arn` and `cloudfront_domain`.

Two things are expected after this first apply:

- The reports service in ECS keeps restarting. Its image does not exist until the pipeline builds it.
- The database is empty. The pipeline runs the migrations.

For production, repeat with `backend-prod.hcl` and `envs/prod.tfvars`. `prod.tfvars` sets `create_github_oidc_provider = false` because an account can only have one GitHub identity provider and `dev` already made it.

### Step 4. Confirm the alert email

AWS sends a message titled "AWS Notification - Subscription Confirmation" to `alert_email`. Click **Confirm subscription**. Until you do, no alarm or low-stock email will arrive.

### Step 5. Configure GitHub (GitHub website)

1. In your repository open **Settings**, then **Environments**, and create `dev` and `prod`.
2. On `prod`, tick **Required reviewers** and add yourself. Production deploys now wait for your approval.
3. In each environment, under **Environment variables**, add:

   | Name                     | Value                                           |
   | ------------------------ | ----------------------------------------------- |
   | `AWS_REGION`             | `ap-south-1`                                    |
   | `AWS_DEPLOY_ROLE_ARN`    | that stage's `github_deploy_role_arn` output    |
   | `AWS_TERRAFORM_ROLE_ARN` | that stage's `github_terraform_role_arn` output |
   | `ALERT_EMAIL`            | your alert email                                |
   | `TF_STATE_BUCKET`        | your state bucket name                          |

4. In each environment, under **Environment secrets**, add `SERVERLESS_ACCESS_KEY`. Create it at serverless.com under **Settings**, then **Access Keys**.
5. Under **Settings**, **Secrets and variables**, **Actions**, **Variables** (repository level), add `AWS_PLAN_ROLE_ARN` (the prod `github_plan_role_arn` output), `AWS_REGION` and `TF_STATE_BUCKET`. Pull requests that touch `infra/` then get a read-only `terraform plan`.

None of these are AWS keys. GitHub proves who it is with OIDC, and AWS hands out short-lived credentials per job.

## First deployment

Push to `main`. In the **Actions** tab you will see **Deploy** run these steps:

1. CI checks: lint, types, tests including the 200-shopper concurrency test, builds, `terraform validate`.
2. `terraform apply` with the plan for this stage.
3. Migrations, through the `migrate` Lambda inside the VPC.
4. The reports image is built, pushed to ECR and rolled out to ECS.
5. `serverless deploy` creates the Lambda functions and both API Gateway APIs.
6. API smoke test, including a real checkout of a hidden test product and `saleSummary` with `oversoldUnits = 0`.
7. The storefront is built with the real API addresses, published to S3 and switched on.
8. Final smoke test, including the website.

The job summary shows the website address, the API addresses and the previous versions that a rollback would return to.

For production, open **Actions**, **Deploy**, **Run workflow**, choose `prod`, then approve it when GitHub asks.

## Testing the deployed shop

- Open the website address from the job summary. You should see the "Live" dot in the header.
- Open `/admin` in a second window and enter the admin token. To read it: AWS Console, **Secrets Manager**, the secret `orbit-digital-<stage>/admin-token`, **Retrieve secret value**.
- Buy something in the first window and watch the war room update.
- Run the load test against the deployed API: see `docs/loadtest.md`.
- Run the smoke test from your computer. `scripts/smoke-deployed.sh` takes the API address and, optionally, the website address. Setting `ADMIN_TOKEN` before it adds the report check:

```
ADMIN_TOKEN=paste-token-here scripts/smoke-deployed.sh https://abc123.execute-api.ap-south-1.amazonaws.com https://d111111abcdef8.cloudfront.net
```

`ADMIN_TOKEN=...` at the start of the line sets that value for this one command only.

## Teardown (stop paying)

Do it in this order. Each part depends on the one after it.

1. **Lambda stack.** AWS Console, **CloudFormation**, select the stack `orbit-digital-api-<stage>`, **Delete**. Wait until it is gone. This removes the functions and both API Gateway APIs.
2. **Production only.** Set `db_deletion_protection = false` in `envs/prod.tfvars`, then run `terraform apply` with that file once, so the next step is allowed to delete the database.
3. **Everything Terraform made.** From `infra/terraform`, with the same `-var` values as Step 3:

   ```
   terraform destroy -var-file=envs/dev.tfvars -var alert_email=you@example.com -var github_repo=your-user/your-repo -var state_bucket=your-bucket-name
   ```

   `destroy` shows everything it will delete and asks you to type `yes`. The website bucket and the image repository are set to empty themselves first. In production a final database snapshot is kept.

4. **State bucket, last.** AWS Console, **S3**, select the state bucket, **Empty**, then **Delete**.
5. **Serverless deployment bucket.** Serverless Framework keeps uploads in a bucket whose name starts with `serverless-framework-deployments-`. Empty and delete it the same way if you are done with Serverless in this region.
