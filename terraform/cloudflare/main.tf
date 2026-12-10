# Cloudflare DNS Management for ankitraj.cloud
terraform {
  required_version = ">= 1.0"
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.0"
    }
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Remote state configuration - S3 backend with DynamoDB locking
  backend "s3" {
    bucket         = "portfolio-ankit-terraform-state"
    key            = "portfolio/cloudflare/terraform.tfstate"
    region         = "eu-north-1"
    encrypt        = true
    dynamodb_table = "portfolio-ankit-terraform-locks"
  }
}

# AWS Provider for backend (required for S3 state)
provider "aws" {
  region = "eu-north-1"
}

# Configure Cloudflare Provider
provider "cloudflare" {
  api_token = var.cloudflare_api_token
}

# Variables
variable "cloudflare_api_token" {
  description = "Cloudflare API Token with DNS edit permissions"
  type        = string
  sensitive   = true
}

variable "cloudflare_zone_id" {
  description = "Cloudflare Zone ID for ankitraj.cloud"
  type        = string
}

variable "cloudflare_account_id" {
  description = "Cloudflare Account ID"
  type        = string
}

variable "api_gateway_domain" {
  description = "AWS API Gateway domain"
  type        = string
  default     = "jmgjkrpp65.execute-api.eu-north-1.amazonaws.com"
}

variable "custom_domain_target" {
  description = "AWS API Gateway custom domain target (from API Gateway custom domain setup)"
  type        = string
}

variable "profile_domain_target" {
  description = "AWS API Gateway custom domain target for profile.ankitraj.cloud"
  type        = string
  default     = ""
}

variable "blog_domain_target" {
  description = "AWS API Gateway custom domain target for blog.ankitraj.cloud"
  type        = string
  default     = ""
}

variable "acm_validation_name" {
  description = "ACM certificate validation CNAME name"
  type        = string
  default     = "_fda1caf491ef2ac8c3dc323852e4243d"
}

variable "acm_validation_value" {
  description = "ACM certificate validation CNAME value"
  type        = string
  default     = "_a21d0ea08f7f5d4ec86278a9b3b41242.jkddzztszm.acm-validations.aws."
}

variable "ci_probe_secret" {
  description = "Shared secret sent in the x-ci-probe header by CI health/smoke checks. Requests carrying this value skip Cloudflare WAF/bot products so CI runner IPs are not falsely blocked. Leave empty to disable the bypass rule."
  type        = string
  sensitive   = true
  default     = ""
}

variable "enable_ci_probe_ruleset" {
  description = "Create the CI probe WAF bypass ruleset. Requires the Cloudflare API token to have the Zone > Firewall Services > Edit (rulesets) permission. Leave false when the token only has DNS edit scope; the origin-gated CI health check works without this rule."
  type        = bool
  default     = false
}

variable "enable_cache_rule" {
  description = "Create the edge cache rule that caches static HTML responses at Cloudflare to cut API Gateway requests and origin data-transfer. Requires the Cloudflare API token to have the Zone > Cache Rules > Edit permission. Leave false when the token only has DNS edit scope."
  type        = bool
  default     = false
}

# ==================== SSL/TLS Settings ====================

# Set SSL mode to Full (Cloudflare connects to origin via HTTPS)
resource "cloudflare_zone_settings_override" "ssl_settings" {
  zone_id = var.cloudflare_zone_id

  settings {
    ssl                      = "full"
    always_use_https         = "on"
    automatic_https_rewrites = "on"
    min_tls_version          = "1.2"
    tls_1_3                  = "on"
    # Rocket Loader rewrites every <script> into a deferred type and loads
    # its own inline bootstrap, which the strict CSP (script-src 'self')
    # blocks. The pages need theme.js to run in <head> before first paint.
    rocket_loader = "off"
  }
}

# ==================== Redirect Rule (Root to WWW) ====================

# Redirect ankitraj.cloud to www.ankitraj.cloud using Page Rules
resource "cloudflare_page_rule" "redirect_root_to_www" {
  zone_id  = var.cloudflare_zone_id
  target   = "ankitraj.cloud/*"
  priority = 1

  actions {
    forwarding_url {
      url         = "https://www.ankitraj.cloud/$1"
      status_code = 301
    }
  }
}

# ==================== DNS Records ====================

# DNS Record - Root domain points to www for redirect
resource "cloudflare_record" "root" {
  zone_id = var.cloudflare_zone_id
  name    = "@"
  content = "www.ankitraj.cloud"
  type    = "CNAME"
  ttl     = 1    # Auto
  proxied = true # Cloudflare will handle SSL and redirect
  comment = "Root domain - CNAME to www"
}

# DNS Record - ACM Certificate Validation
resource "cloudflare_record" "acm_validation" {
  zone_id = var.cloudflare_zone_id
  name    = var.acm_validation_name
  content = var.acm_validation_value
  type    = "CNAME"
  ttl     = 1     # Auto
  proxied = false # DNS only - required for ACM validation
  comment = "AWS ACM Certificate Validation"
}

# DNS Record - WWW subdomain to AWS API Gateway Custom Domain (Cloudflare handles SSL)
resource "cloudflare_record" "www" {
  zone_id = var.cloudflare_zone_id
  name    = "www"
  content = var.custom_domain_target # AWS API Gateway custom domain target
  type    = "CNAME"
  ttl     = 1    # Auto
  proxied = true # Cloudflare proxy ON - Cloudflare terminates SSL for www.ankitraj.cloud
  comment = "WWW to AWS API Gateway Custom Domain - Cloudflare proxied for SSL"
}

# DNS Record - Profile subdomain to AWS API Gateway Custom Domain
resource "cloudflare_record" "profile" {
  count   = var.profile_domain_target != "" ? 1 : 0
  zone_id = var.cloudflare_zone_id
  name    = "profile"
  content = var.profile_domain_target
  type    = "CNAME"
  ttl     = 1     # Auto
  proxied = false # DNS only - AWS ACM handles SSL
  comment = "Profile subdomain to AWS API Gateway Custom Domain"
}

# DNS Record - Blog subdomain to AWS API Gateway Custom Domain
resource "cloudflare_record" "blog" {
  count   = var.blog_domain_target != "" ? 1 : 0
  zone_id = var.cloudflare_zone_id
  name    = "blog"
  content = var.blog_domain_target
  type    = "CNAME"
  ttl     = 1     # Auto
  proxied = false # DNS only - AWS ACM (*.ankitraj.cloud) handles SSL, same as profile
  comment = "Blog subdomain to AWS API Gateway Custom Domain"
}

# ==================== AWS SES DKIM Records ====================
# These records enable DKIM signing for emails sent from ankitraj.cloud domain
# Improves email deliverability and prevents spam filtering

resource "cloudflare_record" "ses_dkim_1" {
  zone_id = var.cloudflare_zone_id
  name    = "3hryyszifzsacww3lktwo7pg44pe63w7._domainkey"
  content = "3hryyszifzsacww3lktwo7pg44pe63w7.dkim.amazonses.com"
  type    = "CNAME"
  ttl     = 1     # Auto
  proxied = false # DNS only - required for DKIM
  comment = "AWS SES DKIM Record 1"
}

resource "cloudflare_record" "ses_dkim_2" {
  zone_id = var.cloudflare_zone_id
  name    = "ppohooaykyxf7amjltwaebd7u2d4ndvy._domainkey"
  content = "ppohooaykyxf7amjltwaebd7u2d4ndvy.dkim.amazonses.com"
  type    = "CNAME"
  ttl     = 1     # Auto
  proxied = false # DNS only - required for DKIM
  comment = "AWS SES DKIM Record 2"
}

resource "cloudflare_record" "ses_dkim_3" {
  zone_id = var.cloudflare_zone_id
  name    = "7nvquw6a44t6gdps2sqsnjpvwdq3kmu4._domainkey"
  content = "7nvquw6a44t6gdps2sqsnjpvwdq3kmu4.dkim.amazonses.com"
  type    = "CNAME"
  ttl     = 1     # Auto
  proxied = false # DNS only - required for DKIM
  comment = "AWS SES DKIM Record 3"
}

# SPF Record - Authorizes Amazon SES to send emails for this domain
resource "cloudflare_record" "spf" {
  zone_id = var.cloudflare_zone_id
  name    = "@"
  content = "v=spf1 include:amazonses.com ~all"
  type    = "TXT"
  ttl     = 1 # Auto
  proxied = false
  comment = "SPF record for AWS SES email sending"
}

# DMARC Record - Email authentication policy
resource "cloudflare_record" "dmarc" {
  zone_id = var.cloudflare_zone_id
  name    = "_dmarc"
  content = "v=DMARC1; p=none; rua=mailto:rajankit749@gmail.com"
  type    = "TXT"
  ttl     = 1 # Auto
  proxied = false
  comment = "DMARC policy for email authentication"
}

# ==================== Microsoft Entra ID Domain Verification ====================

# Microsoft 365 / Entra ID domain ownership verification
resource "cloudflare_record" "microsoft_domain_verification" {
  zone_id = var.cloudflare_zone_id
  name    = "@"
  content = "MS=ms91108894"
  type    = "TXT"
  ttl     = 3600
  proxied = false
  comment = "Microsoft Entra ID domain verification for ankitraj.cloud"
}

# ==================== WAF: CI Probe Bypass ====================

# Allow the GitHub Actions health/smoke probe past Cloudflare bot management
# and managed WAF rules. CI runners share datacenter IP ranges that Cloudflare
# bot protection challenges or blocks (HTTP 403), producing false-negative
# smoke tests even when the edge is healthy. The probe sends a secret header;
# this rule skips security products only for requests carrying the correct
# secret, so genuine edge errors (5xx / 52x / connection failures) are still
# caught by the pipeline. Opt-in: requires both a secret and a token granted
# the Zone > Firewall Services > Edit permission, otherwise the apply fails
# with Cloudflare Authentication error (10000).
resource "cloudflare_ruleset" "ci_probe_bypass" {
  count = var.enable_ci_probe_ruleset && var.ci_probe_secret != "" ? 1 : 0

  zone_id     = var.cloudflare_zone_id
  name        = "CI probe WAF bypass"
  description = "Skip WAF/bot products for the authenticated CI health probe"
  kind        = "zone"
  phase       = "http_request_firewall_custom"

  rules {
    ref         = "ci_probe_skip"
    description = "Skip free-tier security products for the CI probe on /health only"
    expression  = "(http.request.uri.path eq \"/health\" and http.request.headers[\"x-ci-probe\"][0] eq \"${var.ci_probe_secret}\")"
    action      = "skip"

    # Free-tier note: Bot Fight Mode (basic) cannot be skipped by custom rules;
    # only these products are honored on the free plan. Managed WAF, Super Bot
    # Fight Mode (http_request_sbfm), Zone Lockdown and Rate Limiting are Pro+
    # and are intentionally omitted.
    action_parameters {
      products = [
        "bic",
        "hot",
        "securityLevel",
        "uaBlock",
      ]
    }

    logging {
      enabled = true
    }
  }
}

# ==================== Cache: Static HTML at the Edge ====================

# Cache static HTML responses at Cloudflare so repeat visitors are served from
# the edge instead of hitting API Gateway -> Lambda on every request. This cuts
# both API Gateway request count ($1.00 / million) and origin data-transfer.
# Dynamic and health paths are excluded so the contact API and CI smoke probe
# always reach the origin. Opt-in: requires the token to have the
# Zone > Cache Rules > Edit permission, otherwise the apply fails with
# Cloudflare Authentication error (10000).
resource "cloudflare_ruleset" "cache_static_html" {
  count = var.enable_cache_rule ? 1 : 0

  zone_id     = var.cloudflare_zone_id
  name        = "Cache static HTML"
  description = "Edge-cache static HTML to reduce origin requests and data transfer"
  kind        = "zone"
  phase       = "http_request_cache_settings"

  rules {
    ref         = "cache_static_html"
    description = "Cache HTML responses except the contact API and health probe"
    expression  = "(not starts_with(http.request.uri.path, \"/api\") and http.request.uri.path ne \"/health\")"
    action      = "set_cache_settings"

    action_parameters {
      cache = true

      edge_ttl {
        mode = "override_origin"
        # 1 hour. Bounds staleness after a deploy while still cutting most
        # repeat-visit origin requests. CI purges cache on deploy.
        default = 3600
      }

      browser_ttl {
        mode = "respect_origin"
      }
    }
  }
}

# Outputs
output "root_record" {
  description = "Root domain CNAME record"
  value       = cloudflare_record.root.hostname
}

output "acm_validation_record" {
  description = "ACM validation CNAME record"
  value       = cloudflare_record.acm_validation.hostname
}

output "www_record" {
  description = "WWW subdomain CNAME record"
  value       = cloudflare_record.www.hostname
}

output "profile_record" {
  description = "Profile subdomain CNAME record"
  value       = var.profile_domain_target != "" ? cloudflare_record.profile[0].hostname : null
}

output "blog_record" {
  description = "Blog subdomain CNAME record"
  value       = var.blog_domain_target != "" ? cloudflare_record.blog[0].hostname : null
}
