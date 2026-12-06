---
name: feature-release
description: Ship a new feature (feat) in my-portfolio-app end to end - OWASP Top 10 pass before the PR, update the animated architecture diagram (docs/architecture.html, README GIF) with official cloud icons and write a design ADR in docs/adr, humanizer pass on any blog post, then confirm the automatic CalVer release after merge. Use when building, raising a PR for, merging or releasing a feat change.
---

# Feature release

A `feat` change in this repo goes through four gates. Do them in order; the first two happen **before** the pull request is raised.

## 1. OWASP Top 10 pass (before raising the PR)

Review the diff against each category and fix what you find before opening the PR:

| Category | What to check in this repo |
| --- | --- |
| A01 Broken access control | New Express routes, static paths under `public/`, path traversal, unknown routes falling through to the SPA shell. |
| A02 Cryptographic failures | Secrets in code or config, TLS settings in Terraform/Cloudflare. |
| A03 Injection / XSS | Escaping in templates; URL scheme allowlists (`javascript:`, `data:`); sanitizers that loop to a fixed point; `innerHTML` with untrusted data; command or shell injection in scripts. |
| A04 Insecure design | Rate limits (`express-rate-limit`), abuse cases for public endpoints (`/api/contact`, `/mcp`). |
| A05 Misconfiguration | helmet CSP (no inline scripts), CORS on API Gateway, S3 public access blocks, IAM least privilege in `terraform/`. |
| A06 Vulnerable components | `npm audit --omit=dev` must be clean. Say whether any dev-only advisory pre-dates the change. |
| A07 Auth failures | OIDC trust policy scope in `terraform/github-oidc`, tokens and API keys. |
| A08 Integrity | SRI on CDN assets, lockfile updated, pinned versions, GitHub Actions pinned. |
| A09 Logging | Errors logged without secrets or PII; log retention. |
| A10 SSRF | Any server-side fetch of user-supplied URLs. |

Also grep the diff for secrets (`AKIA`, `-----BEGIN`, `token`, `password`). Add a regression test for every fix. Put a **Security (OWASP Top 10)** table in the PR body with each category marked fixed, checked or N/A. GitHub CodeQL also runs on the PR; treat its alerts as blocking.

## 2. Animated architecture diagram

If the feature changes what runs, where it runs, or how requests or deploys flow (a new route, service, AWS resource, Cloudflare rule, workflow or third-party call), update [`docs/architecture.html`](../../../docs/architecture.html) in the same PR.

In the same PR, write a design ADR in [`docs/adr/`](../../../docs/adr/README.md): the next number, the headings from ADR 0001 (Status, Date, Context, Decision, Consequences, Alternatives considered), and a row in the index. Base it on the code and a live `terraform plan`, and write it with the `humanizer:humanizer` rules. Also update the hostname and resource tables in `docs/architecture.md`.

The page is self-contained (inline SVG sprite, no external JS), so it works offline and under a strict CSP. To change it:

- **Data, not drawing.** Nodes, edges and flows are arrays in the page's `<script>`:
  - `NODES`: `[id, icon, cx, top, name, sub, detail, idle?]`
  - `EDGES`: `[id, svgPath, label, labelX, labelY, dashed?]`
  - `ENDS`: which nodes each edge touches
  - `FLOWS`: ordered steps `[edgeId, narration, reverse?]` that the packet animates
- **Grid.** Columns at x = 100, 300, 600, 810, 1020, 1230, 1410, 1630. Rows (icon top) at y = 150, 340, 500 inside AWS, and 800 for the GitHub band. Route edges orthogonally (`H`/`V`), and use the corridors at y = 662, 680, 698 between AWS and GitHub.
- **Facts from code.** Take every label and detail from Terraform, workflows and `server.js`, not from memory. Update **Review notes** with anything risky you notice, and fix doc drift in `docs/architecture.md`.
- **Icons.** Rebuild the sprite with the pinned official sets, then replace the hidden `<svg>` block at the top of `<body>`:

  ```bash
  node .claude/skills/feature-release/scripts/icon-sprite.js \
    lambda=aws:architecture-service/AWSLambda region=aws:architecture-group/Region \
    user=aws:resource/User cloudflare=si:cloudflare ... > /tmp/sprite.svg
  node .claude/skills/feature-release/scripts/icon-sprite.js --list aws:architecture-service
  ```

  Use AWS Architecture Icons for AWS services, groups and resources, and Simple Icons brand marks on white tiles for everything else. Never draw an imitation of a vendor icon.
- **README GIF.** GitHub never runs the page's script, so the README embeds a recording. Re-record it after every diagram change and commit the GIF and the static PNG:

  ```bash
  node .claude/skills/feature-release/scripts/record-gif.js --png docs/architecture.png   # GIF + static PNG
  node .claude/skills/feature-release/scripts/record-gif.js --flows deploy --fps 10 /tmp/deploy.gif
  ```

  It drives the page with a virtual clock and writes only changed pixels per frame; keep the GIF under 5 MB.
- **Verify.** Open the page in headless Chrome (Puppeteer is a dev dependency): no console errors, every flow animates, light and dark both read well, and labels don't collide.

## 3. Blog posts

If the feature adds or changes a post in `content/blog/`, load the `humanizer:humanizer` skill before writing. Keep facts exactly as sourced, label vendor figures as the vendor's, then run `npm run blog:build` and commit the generated `public/blog/` output.

## 4. Merge and release

- Push as `restlessankyyy` over HTTPS (never the work account), and leave out Claude attribution trailers.
- After merge, `ci-cd.yml` deploys `main`, and `release.yml` then cuts the next CalVer tag (`vYYYY.MAJOR.MINOR`) automatically. Check that the release exists:

  ```bash
  gh release list --repo restlessankyyy/my-portfolio-app --limit 3
  ```

  Never release before deployment. `release.yml` checks the triggering pipeline run's own **Deploy** and **Smoke Tests** jobs and cuts nothing unless both succeeded, so a docs-only, cancelled or superseded run produces no release. If the deploy failed, fix it and let the next deploy release. Dispatch `release.yml` by hand only when a deployed commit was skipped; it refuses a commit whose pipeline run on `main` did not deploy and pass smoke tests.
- In the release notes, link `docs/architecture.html` whenever the diagram changed.
