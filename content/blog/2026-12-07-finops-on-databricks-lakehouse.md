---
title: "Tracking Databricks spend with system tables, a budget and a dashboard as code"
date: 2026-12-07
category: gen
description: "How I attribute cost on a Databricks lakehouse: the billing system tables, a join to list prices, a budget check, and a FinOps dashboard deployed with an Asset Bundle. Based on my Nordic FinOps Lakehouse project, including what it doesn't do yet."
tags: [finops, databricks, lakehouse, data-engineering]
cover: /img/blog/finops-lakehouse/cover.png
cover_alt: "Cover for the post on FinOps on Databricks: the title beside a grid of Databricks, Python, GitHub and GitHub Actions marks and data, cost and security icons"
---

I built a reference lakehouse for a Nordic fashion retailer: Bronze, Silver and Gold tables under Unity Catalog, a GenAI enrichment step and an AI/BI dashboard, all deployed from GitHub with a Databricks Asset Bundle. One page of that dashboard shows what the workspace costs. This post covers that page: where the numbers come from, how I tie them to a job, and which design choices keep the bill small to begin with.

The data is synthetic and the workspace is a trial, so there are no savings figures here. What you get is the plumbing, plus a list of what I haven't built yet. The code is in [TheCloudHub/nordic-finops-lakehouse](https://github.com/TheCloudHub/nordic-finops-lakehouse). For why FinOps programs struggle inside organisations, see my earlier piece, [Why FinOps is failing the enterprise](https://medium.com/@restlessankyyy/why-finops-is-failing-the-enterprise-and-what-should-replace-it-6e0d4c429e68).

![Architecture of the Nordic FinOps Lakehouse: a data generator feeds a Unity Catalog landing Volume, Auto Loader loads Bronze, Silver and Gold, a SQL warehouse reads Gold and the billing tables for an AI/BI dashboard, a Workflow job runs the Lakeflow pipeline and GenAI enrichment, and GitHub Actions validates and deploys the bundle.](/img/blog/finops-lakehouse/architecture.png)

The diagram is the one in the repo. The billing tables sit on the right of the workspace's second row and feed the same SQL warehouse as the Gold tables, which is why the dashboard can show business numbers and cost side by side. The repo also has an interactive version, `docs/architecture.html`, that animates each flow.

## Where the numbers come from

Databricks records billing in system tables. The one I start from is `system.billing.usage`, which the queries read for `sku_name`, `usage_unit`, `usage_quantity` and `usage_start_time`. The second is `system.billing.list_prices`, which has the default unit price per SKU over time. Joining the two gives an estimate in dollars. The comment at the top of the repo's SQL file says both tables are available on trial and paid tiers, which is why the project can run on a trial workspace.

```sql
SELECT
  sku_name,
  usage_unit,
  ROUND(SUM(usage_quantity), 4) AS total_dbus,
  ROUND(SUM(usage_quantity * list_prices.default_unit_price), 2) AS estimated_usd
FROM system.billing.usage
LEFT JOIN system.billing.list_prices
  ON usage.sku_name = list_prices.sku_name
  AND usage.usage_start_time BETWEEN list_prices.price_start_time
      AND COALESCE(list_prices.price_end_time, CURRENT_TIMESTAMP())
WHERE DATE(usage_start_time) = CURRENT_DATE()
GROUP BY sku_name, usage_unit
ORDER BY estimated_usd DESC;
```

The `BETWEEN` clause matches each usage row to the price that applied when it started, because list prices change over time.

Two limits are worth knowing before you trust the output. The price is `default_unit_price`, a list price, so the result ignores any discount you have. Treat it as an estimate and not as the invoice. The join is also a `LEFT JOIN`, so a SKU with no matching price gets a null estimate, and `SUM` skips nulls. Spend on a SKU without a price drops out of the total without any warning.

## Tying spend to a job

A total by SKU tells you what kind of compute you bought. It doesn't say which workload bought it. The second query groups by the job and run name in `usage_metadata`, for the last seven days:

```sql
SELECT
  usage_metadata.job_name,
  usage_metadata.run_name,
  sku_name,
  ROUND(SUM(usage_quantity), 4)  AS dbus,
  ROUND(SUM(usage_quantity * list_prices.default_unit_price), 2) AS estimated_usd
FROM system.billing.usage
LEFT JOIN system.billing.list_prices
  ON usage.sku_name = list_prices.sku_name
  AND usage.usage_start_time BETWEEN list_prices.price_start_time
      AND COALESCE(list_prices.price_end_time, CURRENT_TIMESTAMP())
WHERE DATE(usage_start_time) >= CURRENT_DATE() - 7
  AND usage_metadata.job_name IS NOT NULL
GROUP BY usage_metadata.job_name, usage_metadata.run_name, sku_name
ORDER BY estimated_usd DESC;
```

In this project the daily run is one job, `nordic-fashion-medallion-job`. It has two tasks: the Lakeflow pipeline that builds Bronze, Silver and Gold, then a notebook that calls a model endpoint to extract attributes from product descriptions. The job name puts both on one line. I haven't split the two tasks apart in the queries.

The dashboard is a cost too. It runs on a SQL warehouse, so a third query filters `sku_name` with `LIKE '%SERVERLESS_SQL%'` to show what queries and dashboard refreshes cost per day.

I also haven't added tags. Neither the job nor the pipeline sets any, and tagging is the usual way to split spend by team or environment. Dev and prod share one workspace and one catalog in this trial setup, so telling them apart today depends on job names and on the separate `nordic_fashion_prod` schema.

## Putting a budget next to the spend

The last query compares cumulative spend with a budget. I used $400 as a guardrail:

```sql
SELECT
  ROUND(SUM(usage_quantity * list_prices.default_unit_price), 2) AS total_spent_usd,
  400.00                                                          AS budget_usd,
  ROUND(400.00 - SUM(usage_quantity * list_prices.default_unit_price), 2) AS remaining_usd,
  ROUND(SUM(usage_quantity * list_prices.default_unit_price) / 400.00 * 100, 1) AS pct_consumed
FROM system.billing.usage
LEFT JOIN system.billing.list_prices
  ON usage.sku_name = list_prices.sku_name
  AND usage.usage_start_time BETWEEN list_prices.price_start_time
      AND COALESCE(list_prices.price_end_time, CURRENT_TIMESTAMP());
```

The dashboard's FinOps page, called FinOps Cost Attribution, has two counters, a bar chart of spend by SKU over 14 days and a line chart of daily spend over 14 days. Both counters read the same spend-versus-budget calculation as the query above.

That means the $400 is typed in two places: the SQL file and the dashboard dataset. If I change one and forget the other, the ad hoc query and the dashboard disagree. A one-row table or a bundle variable would fix it, and I haven't done that yet.

The dashboard is a bundle resource, defined in `dashboards/nordic_fashion_exec.lvdash.json` and deployed with everything else. Deploying only creates a draft. A separate manual workflow publishes it with the SQL warehouse and embedded credentials, which is what lets viewers open it without querying the tables themselves.

## Keeping the bill small by default

Most of the cost control is in two small files. The pipeline is serverless and triggered:

```yaml
serverless: true
photon: true
continuous: false        # triggered; flip to true for streaming SLAs
```

A triggered pipeline updates its tables and stops. A continuous one keeps running to hold latency down. Daily freshness is enough for this data, so triggered is the cheaper default, and the comment marks the switch for when a streaming requirement shows up.

The job runs on a daily schedule, and it is paused:

```yaml
schedule:
  quartz_cron_expression: "0 0 5 * * ?"   # daily at 05:00
  timezone_id: Europe/Stockholm
  pause_status: PAUSED                     # unpause in prod
```

Paused means nothing runs on a timer today, so the dashboard only shows runs I started by hand. I would unpause it in prod.

Deploying and running are separate on purpose. The CD workflows register the bundle and never run the pipeline, and CI only validates it. A merge to `main` can't start a compute-heavy run by accident. Running the job is its own manual workflow where I pick dev or prod.

## Trying it

With the Databricks CLI authenticated to a workspace, the commands from the README are:

```bash
databricks bundle validate
databricks bundle deploy -t dev
databricks bundle run medallion_job -t dev
```

Then open `sql/finops_cost_attribution.sql` in the SQL editor. The file says to run it after the pipeline has run.

## Sources

- [nordic-finops-lakehouse repository](https://github.com/TheCloudHub/nordic-finops-lakehouse)
- [sql/finops_cost_attribution.sql](https://github.com/TheCloudHub/nordic-finops-lakehouse/blob/main/sql/finops_cost_attribution.sql)
- [resources/pipeline.yml](https://github.com/TheCloudHub/nordic-finops-lakehouse/blob/main/resources/pipeline.yml) and [resources/job.yml](https://github.com/TheCloudHub/nordic-finops-lakehouse/blob/main/resources/job.yml)
- [dashboards/nordic_fashion_exec.lvdash.json](https://github.com/TheCloudHub/nordic-finops-lakehouse/blob/main/dashboards/nordic_fashion_exec.lvdash.json)
- [Interactive architecture page](https://github.com/TheCloudHub/nordic-finops-lakehouse/blob/main/docs/architecture.html) (download it and open it in a browser)
