# 🚀 Ankit Raj Portfolio

[![CI/CD Pipeline](https://github.com/restlessankyyy/my-portfolio-app/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/restlessankyyy/my-portfolio-app/actions/workflows/ci-cd.yml)
[![CodeQL](https://github.com/restlessankyyy/my-portfolio-app/actions/workflows/codeql.yml/badge.svg)](https://github.com/restlessankyyy/my-portfolio-app/actions/workflows/codeql.yml)
[![Node.js](https://img.shields.io/badge/Node.js-24-green)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Portfolio website for **Ankit Raj**, Lead Solution Architect and Multi-Cloud Engineer specializing in AWS, Azure, and GCP. The design is built around a symmetrical robotaxi "pod": centred layouts, one rounded radius family, and scenes that alternate between night and day.

🌐 **Live Site:** [https://www.ankitraj.cloud](https://www.ankitraj.cloud)

## ✨ Features

- 🚕 **Scroll-scrubbed hero**: a window grows out of the pod and becomes the next scene, then the manifesto lights up word by word
- 🗂️ **Rolling scenes** with rounded shoulders, stacked work cards that sink as the next one covers them, and a route through the career with a pod that lights each stop
- ♿ **Accessible by default**: skip link, visible focus, keyboard-closable menu, and a complete static page when `prefers-reduced-motion` is set or JavaScript is off
- 🏷️ **Project Filters** (Enterprise, Open Source, AI)
- 🎄 **Holiday theme**, 1 December to 6 January in the visitor's own calendar: snow behind the heroes, a holly sprig and red/green lamps on the pods, bulbs on the header, a "God jul" greeting and a jingle for the honk. A snowflake button in the header switches it off (remembered); `?holiday=on` previews it any day
- 📄 **Auto-generated Resume PDFs** via Puppeteer and GitHub Actions
- ✍️ **Blog** at [blog.ankitraj.cloud](https://blog.ankitraj.cloud): Markdown posts built into static pages, with tags, search, table of contents, syntax-highlighted code, share links, related posts and an RSS feed ([writing guide](content/blog/README.md))
- 🤖 **Agentic Resume Pipeline**: 4-agent AI system (Azure OpenAI or Claude) builds ATS-optimized resumes from job descriptions
- 📱 **Fully Responsive** (1024 / 768 / 480px breakpoints)
- ⚡ **Serverless** on AWS Lambda and API Gateway
- 🔒 **Secure**: keyless OIDC deploys, HTTPS, DKIM/SPF/DMARC, CodeQL, Dependabot
- 📧 **Contact Form** posting to `/api/contact` (AWS SES)
- 🏗️ **Infrastructure as Code** with Terraform for AWS and Cloudflare

## 🛠️ Tech Stack

| Category | Technologies |
|----------|-------------|
| **Frontend** | HTML5, CSS3 (custom properties), Vanilla JS (ES6+ classes) |
| **Fonts** | Outfit, Azeret Mono |
| **Icons** | Inline SVG |
| **Backend** | Node.js 24 (dev/CI), Express.js |
| **Runtime** | AWS Lambda (Node.js 24.x) |
| **PDF Gen** | Puppeteer (HTML to PDF) |
| **Cloud** | AWS Lambda, API Gateway, SES, ACM, S3 |
| **DNS/CDN** | Cloudflare (DNS, SSL, Page Rules) |
| **IaC** | Terraform (AWS + Cloudflare) |
| **CI/CD** | GitHub Actions (7 workflows), keyless AWS via OIDC |
| **Security** | CodeQL, Dependabot, npm audit, Dependency Review, Secret Scanning |

## 📁 Project Structure

| Path | Purpose |
|------|---------|
| `public/` | Static frontend served by Express (HTML, CSS, JS, images) |
| `content/blog/` | Blog posts in Markdown, built into `public/blog/` by `scripts/build-blog.js` |
| `scripts/` | Resume HTML templates, Puppeteer PDF generators and the blog generator |
| `scripts/agent/` | Agentic Resume Pipeline (4 agents: JD Analyzer, Experience Mapper, Resume Writer, ATS Scorer) |
| `terraform/` | Infrastructure as Code (AWS, Cloudflare, OIDC, remote state) |
| `docs/` | Architecture, pipeline, CI/CD, and deployment guides |
| `.github/` | GitHub Actions workflows and Dependabot config |
| `mcp/` | MCP server exposing the candidate profile as tools |
| `tests/` | Unit tests (server, lambda, MCP, blog) |
| `server.js` / `lambda.js` | Express server and AWS Lambda handler |

## 📚 Documentation

| Doc | Description |
|-----|-------------|
| [docs/architecture.md](docs/architecture.md) | System architecture: AWS, Cloudflare, hostnames, remote state |
| [docs/adr/](docs/adr/README.md) | Architecture decision records |
| [docs/agentic-pipeline.md](docs/agentic-pipeline.md) | 4-agent AI resume pipeline: architecture, usage, CI/CD |
| [docs/cicd.md](docs/cicd.md) | All GitHub Actions workflows reference |
| [docs/deployment.md](docs/deployment.md) | Deployment guide, Terraform config, secrets |
| [docs/contributing.md](docs/contributing.md) | Contributing guidelines |

## 🚀 Quick Start

### Prerequisites

- Node.js 24+ (`nvm install 24`)
- npm 11+
- AWS CLI configured (for deployment)
- Terraform 1.0+ (for infrastructure)

### Local Development

```bash
# Clone the repository
git clone https://github.com/restlessankyyy/my-portfolio-app.git
cd my-portfolio-app

# Install dependencies
npm install

# Start development server
npm start
# → http://localhost:3000

# Start with hot reload
npm run dev
```

### Generate Resume PDFs

```bash
# Generate primary resume (AWS SA variant)
node scripts/generate-pdf-aws-sa.js
# → Output: public/assets/Profile.pdf

# Generate Nordic photo resume
node scripts/generate-pdf-photo.js
# → Output: public/assets/Profile-Nordic.pdf
```

### Available Scripts

| Command | Description |
|---------|-------------|
| `npm start` | Start production server on port 3000 |
| `npm run dev` | Start with hot reload (nodemon) |
| `npm test` | Run unit tests (server, lambda, MCP, blog) |
| `npm run blog:build` | Rebuild `public/blog/` from `content/blog/*.md` (commit the output) |
| `npm run lint` | Run ESLint on JS files |
| `npm run lint:fix` | Auto-fix lint issues |
| `npm run format` | Format with Prettier |
| `npm run format:check` | Check formatting |
| `npm run validate` | Run lint + format check + tests |
| `npm run build` | Build the blog, then minify CSS + JS for production |
| `npm run deploy` | Deploy to AWS via Terraform |
| `npm run deploy:destroy` | Tear down AWS infrastructure |

## 🔄 CI/CD & Infrastructure

Serverless on **AWS Lambda + API Gateway** (eu-north-1), fronted by **Cloudflare** DNS/SSL, provisioned with **Terraform** (remote state in S3 + DynamoDB lock). Pushes to `main` and PRs run the full GitHub Actions pipeline; all AWS access is keyless via GitHub OIDC (no static keys).

Terraform Validation is **path-aware** — on PRs it runs only when infra files change, and Dependabot PRs skip it. Dependabot updates are grouped, and minor/patch (plus all GitHub Actions) auto-merge once checks pass.

| Topic | Doc |
|-------|-----|
| Architecture + AWS/Cloudflare resources + security | [docs/architecture.md](docs/architecture.md) |
| Pipeline stages, workflows, Dependabot | [docs/cicd.md](docs/cicd.md) |
| Deployment, Terraform config, secrets | [docs/deployment.md](docs/deployment.md) |

## 🤖 Agentic Resume Pipeline

A 4-agent AI system (JD Analyzer, Experience Mapper, Resume Writer, ATS Scorer) that generates ATS-optimized resume PDFs. Supports **Azure OpenAI (gpt-5.4)** and **Anthropic Claude**.

```bash
# Run locally
node scripts/agent/generate.js --jd scripts/agent/jds/microsoft-csa.txt --model gpt-5.4
```

See [docs/agentic-pipeline.md](docs/agentic-pipeline.md) for full architecture, design decisions, and CI/CD integration.

## 🔌 MCP Server

[mcp/server.js](mcp/server.js) exposes the candidate profile (`scripts/agent/candidate-profile.yaml`) to AI assistants over the [Model Context Protocol](https://modelcontextprotocol.io), both locally (stdio) and remotely (Streamable HTTP, stateless, read-only, 60 req/min/IP) at:

```text
https://www.ankitraj.cloud/mcp
```

| Tool | Purpose |
|------|---------|
| `get_profile` | Name, contact links, skill categories, education, role list |
| `list_experience` | Work history, filterable by company or keyword |
| `search_projects` | Notable projects by keyword |
| `get_certifications` | Certifications, filterable by provider |
| `list_publications` | Articles and blog posts |
| `search_profile` | Evidence for a skill/topic across the whole profile |

Resource: `profile://candidate` (full profile as YAML).

```bash
npm run mcp                                       # run on stdio
claude mcp add portfolio -- node "$PWD/mcp/server.js"  # local, Claude Code (repo also ships .mcp.json)
claude mcp add --transport http portfolio-remote https://www.ankitraj.cloud/mcp  # remote
```

## 📊 Architecture

![Animated portfolio architecture: visitors reach Cloudflare, which proxies to an API Gateway HTTP API and an Express Lambda (Node.js 24) in AWS eu-north-1; Lambda sends contact email through Amazon SES and logs to CloudWatch; AI agents call /mcp through the same path; Green Room runs through a Cloudflare Worker to its own API Gateway and Lambda; GitHub Actions deploys through an OIDC token, AWS STS and a deploy role, with Terraform state in S3 and a DynamoDB lock](docs/architecture.gif)

Animated walkthrough of the page view, contact, MCP, Green Room and deploy flows. Static version: [`docs/architecture.png`](docs/architecture.png). Source: [`docs/architecture.html`](docs/architecture.html) (self-contained, with clickable components; open it in a browser). It is updated with every feature release; see [`.claude/skills/feature-release`](.claude/skills/feature-release/SKILL.md).

```mermaid
flowchart LR
    USER([User]) --> CF[Cloudflare<br/>DNS + SSL]
    CF --> APIGW[API Gateway<br/>HTTP v2]
    APIGW --> LAMBDA[Lambda<br/>Node.js 24.x + Express]
    LAMBDA --> SES[SES<br/>contact email]
    LAMBDA --> S3[S3<br/>static assets]
    LAMBDA --> CW[CloudWatch<br/>logs + metrics]

    classDef edge fill:#f97316,stroke:#c2410c,color:#fff
    classDef aws fill:#ff9900,stroke:#cc7a00,color:#000
    class CF edge
    class APIGW,LAMBDA,SES,S3,CW aws
```

See [docs/architecture.md](docs/architecture.md) for full resource details.

## 🧪 Testing

```bash
npm test   # 8 unit tests (health, homepage, static assets, contact API, SPA fallback)
```

## 🛡️ Security

CodeQL, Dependabot, npm audit, Dependency Review, Secret Scanning + Push Protection, keyless OIDC deploys, least-privilege IAM, and TLS 1.2+ on every hostname. See [docs/architecture.md](docs/architecture.md#security) for the full posture.

## 🚢 Deployment

See [docs/deployment.md](docs/deployment.md) for the full deployment guide, Terraform config, and infrastructure details.

## 📝 Contributing

See [docs/contributing.md](docs/contributing.md) for guidelines.

## 📜 License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.

## 👤 Author

**Ankit Raj**, Lead Solution Architect and Multi-Cloud Engineer

- 🌐 Website: [ankitraj.cloud](https://www.ankitraj.cloud)
- 💻 GitHub: [@restlessankyyy](https://github.com/restlessankyyy)
- 💼 LinkedIn: [Ankit Raj](https://www.linkedin.com/in/raj-ankit/)
- 📧 Email: <rajankit749@gmail.com>

---

⭐ Star this repo if you find it helpful!
