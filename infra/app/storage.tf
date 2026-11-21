resource "bunnynet_storage_zone" "app" {
  for_each = local.site_keys

  name                = "${local.name}-web"
  region              = upper(local.config.region)
  replication_regions = []
  zone_tier           = "Standard"
  type                = "S3"

  lifecycle {
    precondition {
      condition     = terraform.workspace != "default" && can(regex("^[a-z][a-z0-9-]*$", terraform.workspace)) && contains(keys(jsondecode(file("${path.module}/../workspace.json"))), terraform.workspace)
      error_message = "Application infrastructure requires a named workspace configured in workspace.json."
    }
  }
}

resource "bunnynet_pullzone" "public" {
  for_each = local.site_keys

  name                          = bunnynet_storage_zone.app[each.key].name
  block_post_requests           = true
  block_no_referer              = false
  cache_enabled                 = true
  cache_expiration_time         = 300
  cache_expiration_time_browser = 60
  cache_errors                  = false
  log_anonymized                = true
  strip_cookies                 = true

  origin {
    type        = "StorageZone"
    storagezone = bunnynet_storage_zone.app[each.key].id
  }

  routing {
    tier  = "Standard"
    zones = ["EU"]
  }
}

# Publication admits only content-hashed filenames under this reserved namespace.
# Response status keeps missing assets and transient failures out of browser caches.
resource "bunnynet_pullzone_edgerule" "cdn_immutable" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["site"].id
  description = "Cache content-hashed application assets for one year"
  match_type  = "MatchAll"
  actions = [
    { type = "OverrideCacheTime", parameter1 = "31536000", parameter2 = null, parameter3 = null },
    { type = "OverrideBrowserCacheTime", parameter1 = "31536000", parameter2 = null, parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Cache-Control", parameter2 = "public, max-age=31536000, immutable", parameter3 = null },
  ]
  triggers = [
    { type = "Url", match_type = "MatchAny", patterns = ["https://${local.site_host}/assets/*", "https://${bunnynet_pullzone.public["site"].name}.${bunnynet_pullzone.public["site"].cdn_domain}/assets/*"], parameter1 = null, parameter2 = null },
    { type = "StatusCode", match_type = "MatchAny", patterns = ["200", "206", "304"], parameter1 = null, parameter2 = null },
  ]
}

resource "bunnynet_pullzone_edgerule" "noindex" {
  count = local.config.indexable ? 0 : 1

  enabled     = true
  pullzone    = bunnynet_pullzone.public["site"].id
  description = "Keep a non-production environment out of search indexes"
  match_type  = "MatchAll"
  actions = [
    { type = "SetResponseHeader", parameter1 = "X-Robots-Tag", parameter2 = "noindex", parameter3 = null },
  ]
  triggers = [
    { type = "Url", match_type = "MatchAny", patterns = ["*"], parameter1 = null, parameter2 = null },
  ]
}
