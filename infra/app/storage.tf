resource "bunnynet_storage_zone" "app" {
  for_each = local.storage

  name                 = "${local.name}-${each.key}"
  region               = upper(local.config.region)
  replication_regions  = []
  zone_tier            = "Standard"
  type                 = "S3"
  custom_404_file_path = contains(["my", "game", "studio"], each.key) ? "/_shell.html" : null
  rewrite_404_to_200   = contains(["my", "game", "studio"], each.key)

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
  cache_expiration_time         = contains(local.distribution, each.key) ? 31536000 : 300
  cache_expiration_time_browser = contains(local.distribution, each.key) ? 31536000 : 60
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

# Explicit edge TTL admits JSON into Smart Cache; browser headers retain each channel's visibility.
resource "bunnynet_pullzone_edgerule" "json" {
  for_each = local.distribution

  enabled     = true
  pullzone    = bunnynet_pullzone.public[each.key].id
  description = "Cache JSON for five minutes at the edge and one minute in browsers"
  match_type  = "MatchAll"

  actions = [
    {
      type       = "OverrideCacheTime"
      parameter1 = "300"
      parameter2 = null
      parameter3 = null
    },
    {
      type       = "OverrideBrowserCacheTime"
      parameter1 = "60"
      parameter2 = null
      parameter3 = null
    },
    {
      type       = "SetResponseHeader"
      parameter1 = "Cache-Control"
      parameter2 = "${each.key == "premium" ? "private" : "public"}, max-age=60"
      parameter3 = null
    },
  ]

  triggers = [{
    type       = "UrlExtension"
    match_type = "MatchAny"
    patterns   = ["json"]
    parameter1 = null
    parameter2 = null
  }]
}

# Excluding JSON makes this visibility/header rule independent of edge-rule execution order.
resource "bunnynet_pullzone_edgerule" "non_json" {
  for_each = local.distribution

  enabled     = true
  pullzone    = bunnynet_pullzone.public[each.key].id
  description = "Keep non-JSON browser caching public or private for one year"
  match_type  = "MatchAll"

  actions = [{
    type       = "SetResponseHeader"
    parameter1 = "Cache-Control"
    parameter2 = "${each.key == "premium" ? "private" : "public"}, max-age=31536000, immutable"
    parameter3 = null
  }]

  triggers = [{
    type       = "UrlExtension"
    match_type = "MatchNone"
    patterns   = ["json"]
    parameter1 = null
    parameter2 = null
  }]
}
