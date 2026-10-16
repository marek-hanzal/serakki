resource "neon_branch_auth" "app" {
  project_id    = neon_project.app.id
  branch_id     = neon_project.app.default_branch_id
  database_name = "app"
}

resource "neon_function" "api" {
  depends_on = [script_run.migration, neon_branch_auth_config.app]

  project_id       = neon_project.app.id
  branch_id        = neon_project.app.default_branch_id
  slug             = "api"
  runtime          = "nodejs24"
  zip_file_path    = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256
  environment_variables = {
    APP_ENV                            = terraform.workspace
    STRIPE_API_KEY                     = var.stripe
    NEON_AUTH_BASE_URL                 = neon_branch_auth.app.base_url
    SERAKKI_AUTH_SECRET                = random_password.auth_session.result
    SERAKKI_AUTH_MAIL_KEY              = resend_api_key.auth.token
    SERAKKI_AUTH_MAIL_SENDER           = "${local.config.mail.sender}@${local.mail_domain}"
    SERAKKI_AUTH_MAIL_NAME             = local.auth.application_name
    SERAKKI_AUTH_MAIL_CALLBACK_ORIGINS = jsonencode(neon_branch_auth_config.app.trusted_domains)
    SERAKKI_HOST                       = "cloud"
    SERAKKI_APP_ORIGIN                 = "https://${local.hosts.site}"
    SERAKKI_ASSET_ORIGIN               = "https://${local.hosts.cdn}"
    SERAKKI_PUBLIC_ORIGIN              = "https://${local.hosts.public}"
    SERAKKI_PREMIUM_ORIGIN             = "https://${local.hosts.premium}"
    SERAKKI_COMMUNITY_ORIGIN           = "https://${local.hosts.community}"
    SERAKKI_PREMIUM_KEY                = bunnynet_pullzone.public["premium"].token_auth_key
    SERAKKI_USER_DATA_ORIGIN           = "https://${local.hosts.my}"
    SERAKKI_USER_DATA_KEY              = bunnynet_pullzone.public["my"].token_auth_key
    SERAKKI_USER_DATA_STORAGE = jsonencode({
      endpoint        = "https://${bunnynet_storage_zone.app["my"].hostname_s3}"
      region          = local.config.region
      bucket          = bunnynet_storage_zone.app["my"].name
      accessKeyId     = bunnynet_storage_zone.app["my"].name
      secretAccessKey = bunnynet_storage_zone.app["my"].password
    })
    S3_ENDPOINT          = "https://${bunnynet_storage_zone.app["private"].hostname_s3}"
    S3_REGION            = local.config.region
    S3_BUCKET            = bunnynet_storage_zone.app["private"].name
    S3_ACCESS_KEY_ID     = bunnynet_storage_zone.app["private"].name
    S3_SECRET_ACCESS_KEY = bunnynet_storage_zone.app["private"].password
    SERAKKI_DEFAULT_GAME = jsonencode({ source = "https://${local.hosts.premium}", projectId = "serakki" })
    SERAKKI_CATALOG_STORAGE = jsonencode([for channel in ["public", "premium", "community"] : {
      url      = "https://${local.hosts[channel]}"
      endpoint = "https://${bunnynet_storage_zone.app[channel].hostname_s3}"
      region   = local.config.region
      bucket   = bunnynet_storage_zone.app[channel].name
      key      = bunnynet_storage_zone.app[channel].password_readonly
    }])
  }
  deployment_timeout = "10m"
}

resource "neon_custom_branch_domain" "api" {
  project_id  = neon_function.api.project_id
  branch_id   = neon_function.api.branch_id
  domain      = try(local.hosts.api, "")
  entity_type = "function"
  entity_id   = neon_function.api.slug
}

resource "bunnynet_dns_record" "api" {
  zone        = data.bunnynet_dns_zone.app.id
  name        = local.dns.api.name
  type        = local.dns.api.type
  value       = neon_custom_branch_domain.api.cname_target
  ttl         = 300
  accelerated = false

  lifecycle {
    precondition {
      condition     = neon_custom_branch_domain.api.cname_target != ""
      error_message = "Neon did not return a custom-domain CNAME target for this region."
    }
  }
}

output "api" {
  description = "Public Neon deployment and managed Auth endpoints."
  value = {
    project_id        = neon_project.app.id
    branch_id         = neon_project.app.default_branch_id
    function_id       = neon_function.api.function_id
    deployment_id     = neon_function.api.current_deployment_id
    native_url        = neon_function.api.invocation_url
    custom_url        = "https://${neon_custom_branch_domain.api.domain}"
    cname_target      = neon_custom_branch_domain.api.cname_target
    auth_base_url     = neon_branch_auth.app.base_url
    auth_jwks_url     = neon_branch_auth.app.jwks_url
    activation_status = neon_custom_branch_domain.api.status
  }
}
