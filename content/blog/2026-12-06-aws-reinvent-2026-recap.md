---
title: "AWS re:Invent 2026: the announcements I'd actually act on"
date: 2026-12-06
category: aws
description: "Open-weights models on Bedrock, spend limits per IAM role, Graviton5 and Trainium3SR, guardrails for agents, and DuckDB inside Athena. My notes on what AWS shipped in Las Vegas and what I plan to try."
tags: [aws, reinvent, ai, security, analytics]
cover: /img/blog/reinvent-2026/cover.png
cover_alt: "re:Invent 2026 recap cover with official AWS service and category icons"
---

re:Invent ran in Las Vegas from November 30 to December 4. Most of the launches were about AI agents, and a surprising share of them were about keeping those agents on a budget and inside the rules.

Most of what follows is in preview, so treat it as a view of where AWS is heading. Performance and cost figures are AWS's own unless I say otherwise.

## Models and inference

<div class="svc-row"><span class="svc"><img src="/img/blog/reinvent-2026/ai.svg" alt="" width="36" height="36" />Artificial intelligence</span><span class="svc"><img src="/img/blog/reinvent-2026/bedrock.svg" alt="" width="36" height="36" />Amazon Bedrock</span><span class="svc"><img src="/img/blog/reinvent-2026/agentcore.svg" alt="" width="36" height="36" />Bedrock AgentCore</span></div>

### Amazon Ergo

Ergo is a new open-weights model from Amazon, aimed at software engineering and agentic workflows. It runs on Bedrock on Trainium3 and is available in Kiro. AWS quotes more than 400 output tokens per second on Trainium3, and up to 2,200 on the new Trainium3SR system.

On AWS's own DeepSWE run it scores 74.2 pass@1. That puts it second behind Kimi K3.1 Pro at 77.9, and AWS calls it the top U.S. open-weights model. These are vendor benchmarks, so I care more about the license: with open weights you can run it yourself and check the numbers.

### Bedrock Gateway and smart routing

Both are in gated preview. Gateway sets a dollar spend limit per user, group or IAM role, stops requests once the limit is hit, and logs changes in CloudTrail. Smart routing picks the best-fit model within a model family and works with Anthropic and OpenAI models.

AWS says early users saw inference costs drop by 40% to 50%, and monday.com reports 57% in its own testing. The spend limit per IAM role is the part I've wanted for a while, because it makes an AI budget something IAM enforces instead of something a monthly report flags after the money is gone.

### Claude in your own data centre

Claude models (Opus, Sonnet, Haiku and Fable) are now available on-premises in AWS AI Factories through Bedrock, with inference running in the customer's own data centre. AWS also put Claude Managed Agents for Bedrock into preview: Anthropic's agent harness, run by AWS as a managed service, with customer data not shared with Anthropic.

Bedrock AgentCore picked up payments for agentic e-commerce, cost visibility, and simpler connections to external tools (in preview).

## Chips and compute

<div class="svc-row"><span class="svc"><img src="/img/blog/reinvent-2026/compute.svg" alt="" width="36" height="36" />Compute</span><span class="svc"><img src="/img/blog/reinvent-2026/ec2.svg" alt="" width="36" height="36" />Amazon EC2</span></div>

Trainium3SR pairs Trainium3 with a new SRAM-based chip. Trainium3 handles prefill and the new chip handles decode. It's in limited preview, with more capacity promised over the next few months. Trainium4 is due in the second half of 2027, targeting 10x the compute, 5x the memory bandwidth and 2x the memory capacity of Trainium3.

On the CPU side there are six new Graviton5 instances. The only one named in the announcement is C9gn, which pairs Graviton5 with Nitro v7 for up to 600 Gbps of networking. Others go up to 120 TB of local storage or up to 3 TB of memory. Nitro v7 itself delivers up to 1.6 Tbps per card, four times the previous generation, with 10x the message rate.

For GPU work there are EC2 P7-VeraRubin UltraServers and P7-Rubin instances on NVIDIA's Vera Rubin architecture. I didn't find published figures for them in the launch material.

The Graviton news has a small, practical consequence for me: both Lambda functions behind this site still run on `x86_64`. Moving them to `arm64` is now on my list.

## Guardrails for agents

<div class="svc-row"><span class="svc"><img src="/img/blog/reinvent-2026/security.svg" alt="" width="36" height="36" />Security, identity and compliance</span></div>

AWS Greenlight is a new automated reasoning service, in preview. You write rules in plain language, Greenlight turns them into deterministic rules, and an engine outside the agent's harness enforces them in the open-source Strands Box sandbox. It ships as a power for Kiro and as a plugin for Claude Code and Codex.

AWS Continuum added three capabilities, all in preview:

- Software supply chain: blocks malicious open-source packages, agent skills and MCP servers at build time.
- Threats: finds validated threats in production and responds to them.
- Agents: inventories AI agents across AWS, Azure and Google Cloud, and adds the AWS-hosted ones to an agent registry.

Project C2 pairs agentic AI with automated reasoning to find bugs. AWS says it found more than 800 bugs across 22 popular open-source projects, and it's opening access to a limited number of customers.

I'll follow this section most closely. This site serves an MCP server, and blocking malicious MCP servers at build time is the kind of check I want in place before an agent loads a tool.

## Data and analytics

<div class="svc-row"><span class="svc"><img src="/img/blog/reinvent-2026/athena.svg" alt="" width="36" height="36" />Amazon Athena</span><span class="svc"><img src="/img/blog/reinvent-2026/analytics.svg" alt="" width="36" height="36" />Analytics</span><span class="svc"><img src="/img/blog/reinvent-2026/aurora.svg" alt="" width="36" height="36" />Amazon Aurora</span><span class="svc"><img src="/img/blog/reinvent-2026/s3.svg" alt="" width="36" height="36" />Amazon S3</span></div>

Athena is now the first AWS analytics service built on DuckDB, in preview. DuckDB is also coming to EMR and being built into Redshift, with more services through 2027. If you already use DuckDB on a laptop for quick analysis, the same engine is about to sit behind a managed service.

AWS Context is generally available and makes context graph creation free across Aurora, RDS, DynamoDB, Athena, Redshift and S3 Tables. It connects to data where it lives and maps business terms and rules onto it.

Smaller but useful: Aurora PostgreSQL can now integrate with S3 Tables (preview), Aurora database branching is in preview, and S3 Metadata no longer charges a monthly fee for live inventory tables.

## Building and shipping apps

<div class="svc-row"><span class="svc"><img src="/img/blog/reinvent-2026/amplify.svg" alt="" width="36" height="36" />AWS Amplify</span><span class="svc"><img src="/img/blog/reinvent-2026/devtools.svg" alt="" width="36" height="36" />Developer tools</span><span class="svc"><img src="/img/blog/reinvent-2026/connect.svg" alt="" width="36" height="36" />Amazon Connect</span><span class="svc"><img src="/img/blog/reinvent-2026/transform.svg" alt="" width="36" height="36" />AWS Transform</span></div>

Amplify was relaunched as AWS's single place to build and deploy apps. The pitch is "launch in under a minute, scale to millions", free to start, with flat-rate pricing and spend controls.

Kiro Crew gives a team one shared crew with the same memory, skills and schedules. When one person corrects it, that correction becomes a skill for everyone.

Amazon Connect gained agentic features that predict customer needs and flag where a human should step in. AWS Transform added a mainframe build agent.

## What I'm going to try

1. Request access to Bedrock Gateway and put a spend limit on a single IAM role before rolling it wider.
2. Watch the Continuum supply chain preview for MCP server coverage, since this site runs one.
3. Move this site's Lambda functions to `arm64`.
4. Wait for GA on anything that touches production. Almost everything above is still in preview.

## Sources

- [re:Invent 2026 news briefing](https://www.aboutamazon.com/news/aws/aws-re-invent-2026-ai-news-updates)
- [Amazon Ergo](https://www.aboutamazon.com/amazon-ergo)
- [Bedrock Gateway and smart routing](https://www.aboutamazon.com/news/aws/amazon-bedrock-gateway-smart-routing-reduced-ai-costs)
- [Claude on-premises and Claude Managed Agents](https://www.aboutamazon.com/news/aws/aws-anthropic-claude-on-premises-managed-agents)
- [Trainium3SR, Graviton5 and Nitro v7](https://www.aboutamazon.com/news/aws/aws-trainium3sr-ai-inference-chip)
- [AWS Greenlight](https://www.aboutamazon.com/news/aws/aws-greenlight-automated-reasoning-ai-agents)
- [AWS Continuum](https://www.aboutamazon.com/news/aws/aws-continuum-end-to-end-security-ai-agents)

Icons are from the official AWS Architecture Icons set. Where a product is too new to have its own icon, I used its AWS category icon.
