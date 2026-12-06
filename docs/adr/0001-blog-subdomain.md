# ADR 0001: Serve the blog from blog.ankitraj.cloud

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The blog shipped in #214 as static pages under `www.ankitraj.cloud/blog/`, generated from Markdown by `scripts/build-blog.js` and served by the same Express app on Lambda as the landing page and portfolio. I want the blog on its own hostname, so it has its own address to share, its own canonical URLs and its own RSS feed.

Constraints:

- One HTTP API and one Lambda serve every web hostname today. The AWS budget is USD 5 a month.
- `profile.ankitraj.cloud` already works as a second API Gateway custom domain on the same API, using the `*.ankitraj.cloud` ACM certificate, with a DNS-only Cloudflare CNAME.
- helmet's CSP only allows same-origin scripts, styles and images, and the blog pages use the site's shared `/css`, `/js` and `/img` files.
- Links to `/blog/...` have already been published and must keep working.

## Decision

Add `blog.ankitraj.cloud` as a third regional custom domain on the existing HTTP API, the same way as `profile`:

- **AWS:** `aws_apigatewayv2_domain_name.blog_domain` with the wildcard certificate and TLS_1_2, plus an API mapping to the existing stage. A live plan shows 2 to add, 0 to change, 0 to destroy.
- **Cloudflare:** a DNS-only CNAME `blog` to the custom domain's target. CI reads the target from Terraform output on apply, and looks it up live for the plan preview.
- **Express:** a middleware maps the blog host onto `public/blog/`, so `/<slug>/` serves `public/blog/<slug>/index.html`. `/css/`, `/js/`, `/img/`, `/assets/` and `/favicon.ico` still come from the site root. Unknown paths get the blog's 404 page.
- **Redirects:** on every other host, `/blog` and `/blog/*` return a 301 to the same path on `blog.ankitraj.cloud`. The target origin is fixed, so the redirect can't be used to send visitors to another site.
- **Sections:** every post has a required `category` (aws, azure, gcp, ai or gen for general tech) and lives at `/<category>/<slug>/`. Each section has an index page at `/<category>/`, tags stay at `/tags/<tag>/`, and the feed is `/feed.xml`. Absolute URLs use `https://blog.ankitraj.cloud`. Slugs that would collide with a section or a root asset path are rejected at build time.
- **Moved posts:** the generator writes `redirects.json` mapping each post's earlier `/<slug>/` URL to its section URL. Express answers those with a single 301, on the blog host and from `www…/blog/<slug>/`.
- **Local development:** `http://blog.localhost:3000` (browsers resolve `*.localhost` to loopback). `localhost:3000/blog/` redirects there.

## Consequences

- No new service and no new deploy path: two AWS resources and one DNS record, shipped by the existing pipeline.
- Old links keep working through one 301 each, and feed readers follow it to the new feed URL. A post's category is part of its URL, so moving a post to another section changes its URL; add the old path to the redirect map when that happens.
- The blog skips the Cloudflare edge, as `profile` does: no WAF, DDoS mitigation or edge caching, and readers connect to the API Gateway custom domain directly. The diagram's review notes track this for both hostnames.
- The blog shares the portfolio Lambda's concurrency and rate limits. A traffic spike on one affects the other.
- `RESERVED_SLUGS` in `scripts/build-blog.js` and `SHARED_ASSET` in `server.js` must agree. `tests/blog.test.js` covers the asset paths, the redirects (including a `//host` path), path traversal attempts and a reserved slug.

## Alternatives considered

- **Keep `/blog/` on `www.ankitraj.cloud`.** No infrastructure change, but no separate hostname, which was the point of the change.
- **Static hosting (S3 and CloudFront, or Cloudflare Pages).** Cheaper per request and cached at the edge, but it adds a second hosting stack and deploy pipeline next to the single-Lambda design. Worth revisiting if blog traffic grows.
- **Proxied Cloudflare CNAME.** Puts the blog behind the WAF and cache, like `www.ankitraj.cloud`. I kept DNS only to match `profile`, so both can move to proxied together in one change, with the SSL mode raised to Full (strict) at the same time.
- **Cloudflare Worker in front of the execute-api hostname, as Green Room does.** Not needed here: API Gateway accepts the custom domain's Host header, so a Worker would only add a hop.
