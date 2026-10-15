locals {
  auth = try(local.config.auth[terraform.workspace], {})
}

resource "random_password" "auth_session" {
  length  = 64
  special = false
}

# Feature settings have their own lifecycle; the integration still owns enablement.
resource "neon_branch_auth_config" "app" {
  depends_on = [bunnynet_dns_record.mail_dmarc]

  project_id       = neon_branch_auth.app.project_id
  branch_id        = neon_branch_auth.app.branch_id
  database_name    = neon_branch_auth.app.database_name
  application_name = try(local.auth.application_name, null)
  allow_localhost  = try(local.auth.allow_localhost, null)
  magic_link       = try(local.auth.magic_link, null)
  trusted_domains = concat(
    [for target in ["my", "game", "studio", "api"] : "https://${local.hosts[target]}"],
    terraform.workspace == "dev" ? ["https://my.serakki.localhost:1355", "https://api.serakki.localhost:1355"] : [],
  )
  email_provider = {
    type         = "standard"
    host         = "smtp.resend.com"
    port         = 465
    username     = "resend"
    password     = resend_api_key.auth.token
    sender_email = "${local.config.mail.sender}@${local.mail_domain}"
    sender_name  = local.auth.application_name
  }
}
