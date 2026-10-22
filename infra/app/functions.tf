resource "neon_function" "api" {
  depends_on = [script_run.migration, bunnynet_dns_record.mail_dmarc, stripe_product_feature.access]

  project_id       = neon_project.app.id
  branch_id        = neon_project.app.default_branch_id
  slug             = "api"
  runtime          = "nodejs24"
  zip_file_path    = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256
  environment_variables = {
    APP_ENV               = terraform.workspace
    STRIPE_API_KEY        = var.stripe
    STRIPE_PUBLIC_KEY     = var.stripe_public
    STRIPE_WEBHOOK_SECRET = stripe_webhook_endpoint.licenses.secret
    SERAKKI_STRIPE_OFFERS = jsonencode(local.stripe_catalog)
    SERAKKI_CHECKOUT_POLICY = jsonencode({
      consent    = jsondecode(file("${path.module}/../stripe.json")).checkout.consent
      termsUrl   = "https://${local.hosts.site}/legal/terms"
      licenseUrl = "https://${local.hosts.site}/legal/license"
    })
    SERAKKI_AUTH_SECRET        = random_password.auth_session.result
    SERAKKI_AUTH_MAIL_KEY      = resend_api_key.auth.token
    SERAKKI_AUTH_MAIL_SENDER   = "${local.config.mail.sender}@${local.mail_domain}"
    SERAKKI_AUTH_MAIL_NAME     = local.config.auth.name
    SERAKKI_AUTH_ORIGINS       = jsonencode(local.config.auth.origins)
    SERAKKI_REGISTRATION_LIMIT = tostring(local.config.auth.limit)
    SERAKKI_HOST               = "cloud"
    SERAKKI_APP_ORIGIN         = "https://${local.hosts.site}"
    SERAKKI_ASSET_ORIGIN       = "https://${local.hosts.cdn}"
    SERAKKI_PUBLIC_ORIGIN      = "https://${local.hosts.public}"
    SERAKKI_PREMIUM_ORIGIN     = "https://${local.hosts.premium}"
    SERAKKI_COMMUNITY_ORIGIN   = "https://${local.hosts.community}"
    SERAKKI_PREMIUM_KEY        = bunnynet_pullzone.public["premium"].token_auth_key
    SERAKKI_USER_DATA_ORIGIN   = "https://${local.hosts.my}"
    SERAKKI_USER_DATA_KEY      = bunnynet_pullzone.public["my"].token_auth_key
    SERAKKI_USER_DATA_STORAGE = jsonencode({
      endpoint        = "https://${bunnynet_storage_zone.app["my"].hostname_s3}"
      region          = local.config.region
      bucket          = bunnynet_storage_zone.app["my"].name
      accessKeyId     = bunnynet_storage_zone.app["my"].name
      secretAccessKey = bunnynet_storage_zone.app["my"].password
    })
    SERAKKI_CATALOG_STORAGE = jsonencode([for channel in ["public", "premium", "community"] : {
      url      = "https://${local.hosts[channel]}"
      endpoint = "https://${bunnynet_storage_zone.app[channel].hostname_s3}"
      region   = local.config.region
      bucket   = bunnynet_storage_zone.app[channel].name
      key      = bunnynet_storage_zone.app[channel].password_readonly
    }])
    SERAKKI_CATALOG_PUBLICATION_STORAGE = jsonencode([for channel in ["public", "premium", "community"] : {
      url      = "https://${local.hosts[channel]}"
      endpoint = "https://${bunnynet_storage_zone.app[channel].hostname_s3}"
      region   = local.config.region
      bucket   = bunnynet_storage_zone.app[channel].name
      key      = bunnynet_storage_zone.app[channel].password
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
  description = "Public API deployment with self-hosted Better Auth."
  value = {
    project_id        = neon_project.app.id
    branch_id         = neon_project.app.default_branch_id
    function_id       = neon_function.api.function_id
    deployment_id     = neon_function.api.current_deployment_id
    native_url        = neon_function.api.invocation_url
    custom_url        = "https://${neon_custom_branch_domain.api.domain}"
    cname_target      = neon_custom_branch_domain.api.cname_target
    activation_status = neon_custom_branch_domain.api.status
  }
}
