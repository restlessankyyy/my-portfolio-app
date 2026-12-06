---
title: "Moving my Lambda functions from Node.js 22 to 24 (and why Terraform said no)"
date: 2026-12-06
description: "AWS Health flagged my Lambda functions for the Node.js 22 end of support. The runtime change was one line; the Terraform AWS provider was the real upgrade."
tags: [aws, lambda, terraform, nodejs]
---

This site runs on two small Lambda functions behind API Gateway: the portfolio itself and a side project called Green Room. Neither had changed in a while, so I didn't expect much when an **ACTION_REQUIRED** event showed up in AWS Health.

## What AWS Health flagged

The event was an `AWS_LAMBDA_PLANNED_LIFECYCLE_EVENT`, scoped to my account, listing both functions as affected. The message: Lambda is ending support for the `nodejs22.x` runtime, following the upstream Node.js 22 end of life in April 2027.

End of support happens in stages, and the stages matter more than the headline date:

| Date | What changes |
| --- | --- |
| 30 May 2027 | No more security patches. The runtime disappears from the console. |
| 29 Jul 2027 | You can no longer **create** functions on `nodejs22.x`. |
| 31 Aug 2027 | You can no longer **update** functions on `nodejs22.x`. |

Invocations keep working throughout, so it's tempting to ignore. The last date is the one that bites: my CI pipeline runs `aws lambda update-function-code` on every merge to `main`, so after 31 August every deploy would fail.

> AWS Health only lists functions whose `$LATEST` uses the runtime. If you publish versions, list those separately with `--function-version ALL`.

You can pull the affected resources without opening the console:

```bash
aws health describe-affected-entities \
  --region us-east-1 \
  --filter eventArns="<event-arn>" \
  --query 'entities[].entityValue'
```

The same list is under **Affected resources** in the Health Dashboard.

## The one-line fix

Both functions are defined in Terraform, so the change looked trivial:

```hcl
resource "aws_lambda_function" "portfolio" {
  function_name = "${var.project_name}-${var.environment}-${random_string.suffix.result}"
  handler       = "lambda.handler"
  runtime       = "nodejs24.x" # was nodejs22.x
  timeout       = 30
  memory_size   = 512
}
```

Then `terraform validate` failed:

```text
Error: expected runtime to be one of ["nodejs" ... "nodejs20.x" ... "nodejs22.x"], got nodejs24.x
```

## Why the provider rejected it

The AWS provider validates `runtime` against a hard-coded list, and my stacks pinned `version = "~> 5.0"`. The 5.x line ended at **5.100.0**, which predates `nodejs24.x`, so no 5.x release can ever accept it.

The lock file wasn't committed either, so CI resolved "latest 5.x" on every run. That meant I couldn't fix it by updating a lock file; the constraint itself had to change:

```hcl
terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}
```

A major provider bump on a live stack is where I slow down. Before opening the PR I ran a read-only plan against the real state for both stacks:

```bash
terraform init -upgrade
terraform plan -lock=false
```

Each plan came back with exactly one in-place change, the runtime, and nothing to add or destroy. That's the signal I wanted: v6 read my existing resources without wanting to rewrite them.

## Keeping everything on one Node version

A runtime upgrade is a good moment to remove version drift. I found Node 22 pinned in more places than the Lambda:

- the Green Room `Dockerfile` base image (`node:22-alpine`)
- its `engines` field and CI `NODE_VERSION`
- two GitHub Actions workflows that generate my CV PDFs
- `.nvmrc`

All of them now say 24, so local development, CI and production run the same major version. Tests pass on it, and the next deprecation notice will be a single search-and-replace.

## Takeaways

- **Read the stages, not the headline date.** "Can't update" is what breaks a CI/CD pipeline, and it comes three months after end of support.
- **Provider version pins hide runtime support.** A `~> 5.0` constraint quietly froze the set of Lambda runtimes Terraform would accept.
- **Plan against real state before a major provider bump.** A clean, single-attribute diff is cheap insurance.
- **Fix the drift while you're there.** One Node version everywhere makes the next upgrade boring, which is what you want.
