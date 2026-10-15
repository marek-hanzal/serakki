resource "bunnynet_storage_zone" "app" {
  for_each = local.storage

  name                = "${local.name}-${each.key}"
  region              = upper(local.config.region)
  replication_regions = []
  zone_tier           = "Standard"
  type                = "S3"

  lifecycle {
    precondition {
      condition     = contains(["dev", "prod"], terraform.workspace)
      error_message = "Application infrastructure requires the dev or prod workspace."
    }
  }
}

resource "bunnynet_pullzone" "public" {
  for_each = local.public

  name                          = bunnynet_storage_zone.app[each.key].name
  block_post_requests           = true
  block_no_referer              = false
  cache_enabled                 = true
  cache_expiration_time         = 300
  cache_expiration_time_browser = 60
  cache_errors                  = false
  log_anonymized                = true
  strip_cookies                 = true
  cors_enabled                  = contains(["game", "public", "premium", "community"], each.key)
  cors_extensions               = contains(["public", "premium", "community"], each.key) ? ["json", "avif", "ogg", "png", "jpg", "jpeg", "webp"] : each.key == "game" ? ["avif", "ogg", "png"] : []
  token_auth_enabled            = each.key == "premium"
  token_auth_ip_validation      = false
  block_root_path               = each.key == "premium"

  origin {
    type        = "StorageZone"
    storagezone = bunnynet_storage_zone.app[each.key].id
  }

  routing {
    tier  = "Standard"
    zones = ["EU"]
  }
}

resource "bunnynet_pullzone_edgerule" "premium_catalog" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["premium"].id
  description = "Expose premium catalog metadata and public preview artwork"
  match_type  = "MatchAll"

  actions = [{
    type       = "DisableTokenAuthentication"
    parameter1 = null
    parameter2 = null
    parameter3 = null
  }]

  triggers = [{
    type       = "Url"
    match_type = "MatchAny"
    patterns = [
      "https://${local.hosts["premium"]}/catalog.json",
      "https://${local.hosts["premium"]}/catalog/*.avif",
      "https://${bunnynet_pullzone.public["premium"].name}.${bunnynet_pullzone.public["premium"].cdn_domain}/catalog.json",
      "https://${bunnynet_pullzone.public["premium"].name}.${bunnynet_pullzone.public["premium"].cdn_domain}/catalog/*.avif",
    ]
    parameter1 = null
    parameter2 = null
  }]
}
