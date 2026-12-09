# Cost

Rough monthly cost of one stage in Mumbai (`ap-south-1`), left running with little traffic. Prices change. Check them in the AWS Pricing Calculator before you rely on them. All in US dollars.

| Item                                                    | Approximate cost a month | Notes                                                  |
| ------------------------------------------------------- | ------------------------ | ------------------------------------------------------ |
| NAT gateway                                             | 33 + data                | The biggest fixed cost. One per zone doubles it.       |
| Public IPv4 address for the NAT                         | 4                        | AWS charges for public IPv4 addresses.                 |
| RDS PostgreSQL `db.t4g.micro`, 20 GB gp3                | 15 to 18                 | Multi-AZ doubles the instance part.                    |
| RDS Proxy                                               | about 22                 | Charged per vCPU of the database, with a minimum of 2. |
| Internal application load balancer                      | 17 + usage               |                                                        |
| Fargate, 1 task of 0.25 vCPU and 0.5 GB                 | 9 to 10                  | Each extra task adds the same.                         |
| CloudWatch: about 30 alarms, 1 dashboard, logs          | 6 to 10                  | Logs are kept 14 days to keep this low.                |
| Secrets Manager, 2 secrets                              | 1                        |                                                        |
| Lambda, API Gateway, DynamoDB, S3, CloudFront, SNS, ECR | under 5 at low traffic   | Pay per use. Near zero when idle.                      |
| **Total, idle**                                         | **roughly 110 to 130**   |                                                        |

Optional extras:

| Option                                                    | Cost                                             |
| --------------------------------------------------------- | ------------------------------------------------ |
| WAF (`enable_waf`)                                        | about 5 a month plus 0.60 per million requests   |
| Provisioned concurrency for the sale (`saleWarmCapacity`) | paid per hour while warm. Keep the window short. |
| Read replica (`db_read_replica`)                          | another database instance                        |

## A load test

A `small` load test (about 4,000 requests) costs cents. A `large` one (hundreds of checkouts a second for several minutes) is still a few dollars of Lambda, API Gateway and database time, but watch the Fargate and Lambda scaling and stop it if something looks wrong.

## Keeping it low

- **Destroy `dev` when you are not using it.** See the teardown steps in `docs/deploy.md`. The database, NAT gateway, proxy and load balancer charge by the hour whether used or not.
- Keep `single_nat_gateway = true` and `db_multi_az = false` outside production.
- Keep `fargate_min_tasks = 1`.
- Leave WAF and pre-warming off except around a real sale.
- Set an AWS Budget: AWS Console, **Billing and Cost Management**, **Budgets**, **Create budget**, a monthly cost budget with an email alert at, for example, 80 percent of what you are willing to spend.
