resource "bunnynet_storage_zone" "app" {
  for_each = local.storage

  name                = "${local.name}-${each.key}"
  region              = upper(local.config.region)
  replication_regions = []
  zone_tier           = "Standard"
  type                = "S3"

  lifecycle {
    prevent_destroy = true

    precondition {
      condition     = contains(["dev", "prod"], terraform.workspace)
      error_message = "Application infrastructure requires the dev or prod workspace."
    }

    precondition {
      condition     = length(setsubtract(local.published, local.public)) == 0
      error_message = "Only public web/asset zones may receive a custom domain."
    }
  }
}

resource "bunnynet_pullzone" "public" {
  for_each = local.public

  name                          = bunnynet_storage_zone.app[each.key].name
  block_post_requests           = true
  block_no_referer              = false
  cache_enabled                 = true
  cache_expiration_time         = each.key == "assets" ? 31536000 : 300
  cache_expiration_time_browser = each.key == "assets" ? 31536000 : 60
  cache_errors                  = false
  log_anonymized                = true
  strip_cookies                 = true
  cors_enabled                  = each.key == "assets"
  cors_extensions = each.key == "assets" ? [
    "json", "svg", "png", "webp", "avif", "jpg", "jpeg", "ogg", "opus", "mp3", "wav", "woff", "woff2",
  ] : []

  origin {
    type        = "StorageZone"
    storagezone = bunnynet_storage_zone.app[each.key].id
  }

  routing {
    tier  = "Standard"
    zones = ["EU"]
  }
}
