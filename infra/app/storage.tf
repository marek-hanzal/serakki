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

    precondition {
      condition     = length(setsubtract(local.published, local.public)) == 0
      error_message = "Only public web zones may receive a custom domain."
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
  cors_enabled                  = contains(["game", "pack"], each.key)
  cors_extensions               = each.key == "pack" ? ["json", "avif", "ogg", "png", "jpg", "jpeg", "webp"] : each.key == "game" ? ["avif", "ogg", "png"] : []
  token_auth_enabled            = each.key == "pack"

  origin {
    type        = "StorageZone"
    storagezone = bunnynet_storage_zone.app[each.key].id
  }

  routing {
    tier  = "Standard"
    zones = ["EU"]
  }
}

# Only the exact public prefix bypasses default token protection, on both hosts.
resource "bunnynet_pullzone_edgerule" "public_packs" {
  pullzone    = bunnynet_pullzone.public["pack"].id
  enabled     = true
  description = "Allow anonymous access only to public packs"
  priority    = 0
  action      = "DisableTokenAuthentication"
  match_type  = "MatchAny"
  triggers = [{
    type       = "Url"
    match_type = "MatchAny"
    patterns = [
      "https://${local.hosts.pack}/public/*",
      "https://${bunnynet_pullzone.public["pack"].name}.${bunnynet_pullzone.public["pack"].cdn_domain}/public/*",
    ]
    parameter1 = null
    parameter2 = null
  }]
}
