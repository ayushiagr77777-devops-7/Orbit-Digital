# Load test: the Black Friday simulator

`loadtest/blackfriday.js` is a k6 script that simulates the sale opening. It is run by hand from your computer, never in CI.

## What it does

Two kinds of traffic at the same time:

- **Doorbuster rush.** New checkout attempts arrive at a fixed rate on the doorbuster products, whether or not the server keeps up. About 1 in 10 "shoppers" are bots reusing a few email addresses, so the per-customer limit gets hit. Some shoppers "double-click" and send the same idempotency key twice, which must return the same order.
- **Browsing.** Virtual shoppers list products, open one, check the countdown, and pause between clicks like people do.

At the end it:

1. prints confirmed versus rejected checkouts, with the reason for each rejection,
2. asks the reports service for `saleSummary` and checks that `oversoldUnits` is 0,
3. compares doorbuster stock before and after.

It fails (non-zero exit) if more than 1 percent of HTTP requests fail, if checkout p95 goes above 1.5 seconds, or if a check fails.

## Intensity

| `INTENSITY`       | Checkouts per second at peak | Browsing shoppers | Length        |
| ----------------- | ---------------------------- | ----------------- | ------------- |
| `smoke`           | 5                            | 5                 | about 40 s    |
| `small` (default) | 30                           | 20                | about 2.5 min |
| `medium`          | 150                          | 100               | about 4 min   |
| `large`           | 500                          | 300               | about 7 min   |

Start with `smoke`, then `small`. `large` creates a real spike: run it only on `dev`, while watching the dashboard.

## Run it against the local stack

You need Docker and the local stack running (`docker compose up -d`). The k6 Docker image is pinned to version 2.4.0, so nothing else needs installing.

```
docker run --rm --network host -u "$(id -u):$(id -g)" -v "$PWD:/work" -w /work grafana/k6:2.4.0 run -e RESET=1 -e ADMIN_TOKEN=local-admin-token-change-me loadtest/blackfriday.js
```

What each part means:

- `docker run` starts a container from an image.
- `--rm` deletes the container when it finishes.
- `--network host` lets the container reach `localhost:4000` on your computer.
- `-u "$(id -u):$(id -g)"` runs as your own user, so the results file it writes belongs to you.
- `-v "$PWD:/work"` shares the current folder (the repository) with the container at `/work`. `-w /work` starts there.
- `grafana/k6:2.4.0` is the k6 image, pinned to one version.
- `run loadtest/blackfriday.js` tells k6 which script to run.
- `-e NAME=value` passes a setting to the script:
  - `RESET=1` calls `resetDemo` first, so the test starts with full stock.
  - `ADMIN_TOKEN` is needed for the reset and for the final `saleSummary` check.
  - Add `-e INTENSITY=smoke` (or `medium`, `large`) to change the load.

A run on the author's laptop with the default `small` profile printed:

```
doorbuster units at start: 590, left now: 0
saleSummary: {"totalOrders":590,"totalUnits":590,"soldOutProducts":3,"oversoldUnits":0}
oversoldUnits = 0 (guarantee held)
Checkouts: 590 confirmed, 2724 rejected (sold out or limits, expected in a flash sale). Duplicate replays: 14.
Rejections by reason: SOLD_OUT 2476, INSUFFICIENT_STOCK 0, LIMIT_EXCEEDED 248, SALE_NOT_LIVE 0, INVALID_PRODUCT 0.
Checkout p95: 17 ms. HTTP failure rate: 0.00%.
```

Exactly as many orders as there were units, and not one more. The full k6 report is saved to `loadtest/results/summary.json` (ignored by git).

## Run it against AWS

Use the API address from the deploy job summary (without `/graphql`) and the admin token (AWS Console, **Secrets Manager**, `orbit-digital-<stage>/admin-token`, **Retrieve secret value**):

```
docker run --rm -u "$(id -u):$(id -g)" -v "$PWD:/work" -w /work grafana/k6:2.4.0 run -e BASE_URL=https://abc123.execute-api.ap-south-1.amazonaws.com -e ADMIN_TOKEN=paste-token -e RESET=1 -e INTENSITY=small loadtest/blackfriday.js
```

`--network host` is not needed here, because the target is on the internet. `BASE_URL` points the script at AWS instead of `localhost`.

The sale must be live, or every checkout is rejected with `SALE_NOT_LIVE` (the script warns you at the start). Set the window in the war room if needed.

## What to watch in CloudWatch while it runs

Open the dashboard `orbit-digital-<stage>` (see `docs/monitoring-rollback.md`) and set it to refresh every 10 seconds.

| Panel                              | What you should see                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Orders per minute and rejections   | Orders climb, then fall to zero as the doorbusters sell out while rejections take over.                      |
| Oversold units                     | Flat at 0 the whole time.                                                                                    |
| Lambda invocations and concurrency | Rising with the load, staying below the reserved limit (50 in prod, 10 in dev).                              |
| Lambda throttles                   | Zero at `small`. At `large` on `dev` (limit 10) you may see some: that is the limit protecting the database. |
| Checkout latency p95               | Stays under the 1.5 s alarm line.                                                                            |
| Database CPU and connections       | CPU rises. Connections stay flat thanks to RDS Proxy.                                                        |
| Live updates delivered             | Rises with orders. Open the shop in a browser during the test and watch the counts drop.                     |
| Reports service CPU                | Rises when the war room or the script asks for reports. At higher loads a second task starts.                |

## Reset afterwards

The doorbusters are sold out after a test. Put the stock back with the **Reset demo** button in the war room, or by running the test again with `-e RESET=1`. `resetDemo` restores starting stock and clears orders and stock history, so use it only on a demo environment.
