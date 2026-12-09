# ADR 0002: Send the contact form only through /api/contact and load no third-party scripts

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The portfolio redesign (the "pod" design on `feat/zoox-robotaxi`) rewrote `public/index.html`, `public/landing.html` and the blog templates. Before it, the pages loaded three things from other origins:

- the EmailJS browser SDK from `cdn.jsdelivr.net`, with `public/js/emailjs-config.js` holding the EmailJS service, template and public key,
- Font Awesome from `cdnjs.cloudflare.com`,
- Google Fonts.

helmet sets `script-src 'self'`, so the browser blocked the EmailJS SDK on every page load. The form already fell back to `POST /api/contact`, which the portfolio Lambda sends with `ses:SendEmail`. The architecture diagram still described EmailJS as the primary contact path and SES as the fallback, which was not what ran.

## Decision

- **Contact:** the form posts JSON to `/api/contact` and nothing else. Lambda rate-limits the route (5 requests per 15 minutes per IP), validates the fields and calls SES. On an error the page shows the message and the owner's address. There is no `mailto:` fallback and no browser-side email service.
- **Scripts:** pages load only same-origin scripts: `js/theme.js` in the head, then `js/modern-portfolio.js`, and `js/blog.js` on blog pages. `emailjs-config.js`, `enhanced-portfolio.js`, the EmailJS SDK and Font Awesome are removed. Icons are an inline SVG sprite.
- **Fonts:** Google Fonts stays (Outfit, and Azeret Mono with `font-display: optional`). The CSP's `style-src` and `font-src` already allow it.
- **Diagram:** `docs/architecture.html` drops the EmailJS node and edges. The contact flow now runs browser → API Gateway (DNS-only `profile` record) → Lambda → SES → inbox.

## Consequences

- The CSP holds with no exceptions, and no third-party script runs on any page.
- Contact delivery depends on SES and the Lambda alone. If SES is unavailable, the visitor sees an error with the email address instead of a silent fallback.
- The EmailJS service, template and public key in the old config file are no longer used and can be revoked in the EmailJS dashboard.
- No AWS or Cloudflare resource changes. `server.js`, `lambda.js`, `terraform/` and the workflows are untouched, so no Terraform plan is affected.
- The blog now shares `css/zoox.css` with the portfolio. `css/modern-style.css` is no longer linked by any page, but it stays in the repo because `tests/server.test.js` and the deploy smoke check request it.

## Alternatives considered

- **Allow `cdn.jsdelivr.net` in `script-src`.** EmailJS would load again, but a third-party script would run on every page with access to the form, and the CSP would carry an exception for one feature.
- **Self-host the EmailJS SDK.** Keeps the browser path working without a CDN exception, but the site would have two delivery paths to monitor for the same form, and SES already works.
- **Keep Font Awesome.** A full icon font and stylesheet from a CDN for a handful of arrows and logos. An inline sprite does the same with no extra request.
