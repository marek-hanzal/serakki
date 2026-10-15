locals {
  auth = try(local.config.auth[terraform.workspace], {})
}

# Feature settings have their own lifecycle; the integration still owns enablement.
resource "neon_branch_auth_config" "app" {
  project_id       = neon_branch_auth.app.project_id
  branch_id        = neon_branch_auth.app.branch_id
  database_name    = neon_branch_auth.app.database_name
  application_name = try(local.auth.application_name, null)
  allow_localhost  = try(local.auth.allow_localhost, null)
  magic_link       = try(local.auth.magic_link, null)
  trusted_domains  = [for target in ["my", "game", "studio"] : "https://${local.hosts[target]}"]
}
