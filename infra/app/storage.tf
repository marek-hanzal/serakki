resource "bunnynet_storage_zone" "app" {
  for_each = local.storage

  name                 = "${local.name}-${each.key == "my" ? "user" : each.key}"
  region               = upper(local.config.region)
  replication_regions  = []
  zone_tier            = "Standard"
  type                 = "S3"
  custom_404_file_path = each.key == "site" ? "/_shell.html" : null
  rewrite_404_to_200   = each.key == "site"

  lifecycle {
    precondition {
      condition     = terraform.workspace != "default" && can(regex("^[a-z][a-z0-9-]*$", terraform.workspace)) && contains(keys(jsondecode(file("${path.module}/../workspace.json"))), terraform.workspace)
      error_message = "Application infrastructure requires a named workspace configured in workspace.json."
    }
  }
}

resource "bunnynet_pullzone" "public" {
  for_each = local.public

  name                          = bunnynet_storage_zone.app[each.key].name
  block_post_requests           = each.key != "site"
  block_no_referer              = false
  cache_enabled                 = each.key != "my"
  cache_expiration_time         = each.key == "my" ? 0 : contains(local.distribution, each.key) ? 31536000 : 300
  cache_expiration_time_browser = each.key == "my" ? 0 : contains(local.distribution, each.key) ? 31536000 : 60
  cache_errors                  = false
  log_anonymized                = true
  strip_cookies                 = each.key != "site"
  cors_enabled                  = contains(["cdn", "public", "premium", "community", "my"], each.key)
  cors_extensions               = each.key == "my" ? ["json", "serasave", "avif", "ogg", "png", "jpg", "jpeg", "webp", "wav", "mp3"] : contains(["public", "premium", "community"], each.key) ? ["json", "avif", "ogg", "png", "jpg", "jpeg", "webp"] : each.key == "cdn" ? ["json", "js", "mjs", "wasm", "css", "woff", "woff2", "avif", "ogg", "png", "jpg", "jpeg", "svg", "webp", "ico"] : []
  token_auth_enabled            = contains(["premium", "my"], each.key)
  token_auth_ip_validation      = false
  block_root_path               = contains(["premium", "my"], each.key)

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
  pullzone    = bunnynet_pullzone.public["cdn"].id
  description = "Cache content-hashed application assets for one year"
  match_type  = "MatchAll"
  actions = [
    { type = "OverrideCacheTime", parameter1 = "31536000", parameter2 = null, parameter3 = null },
    { type = "OverrideBrowserCacheTime", parameter1 = "31536000", parameter2 = null, parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Cache-Control", parameter2 = "public, max-age=31536000, immutable", parameter3 = null },
  ]
  triggers = [
    { type = "Url", match_type = "MatchAny", patterns = ["https://${local.hosts["cdn"]}/assets/*", "https://${bunnynet_pullzone.public["cdn"].name}.${bunnynet_pullzone.public["cdn"].cdn_domain}/assets/*"], parameter1 = null, parameter2 = null },
    { type = "StatusCode", match_type = "MatchAny", patterns = ["200", "206", "304"], parameter1 = null, parameter2 = null },
  ]
}

# Mutable account files have no public exception, browser cache, or CDN write capability.
resource "bunnynet_pullzone_edgerule" "user_data_headers" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["my"].id
  description = "Keep private mutable user data out of browser caches"
  match_type  = "MatchAll"
  actions = [
    { type = "SetResponseHeader", parameter1 = "Cache-Control", parameter2 = "private, no-store", parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Referrer-Policy", parameter2 = "no-referrer", parameter3 = null },
  ]
  triggers = [{ type = "Url", match_type = "MatchAny", patterns = ["*"], parameter1 = null, parameter2 = null }]
}

resource "bunnynet_pullzone_edgerule" "user_data_read_only" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["my"].id
  description = "Reject user data CDN writes"
  match_type  = "MatchAll"
  actions     = [{ type = "BlockRequest", parameter1 = null, parameter2 = null, parameter3 = null }]
  triggers    = [{ type = "RequestMethod", match_type = "MatchNone", patterns = ["GET", "HEAD", "OPTIONS"], parameter1 = null, parameter2 = null }]
}

resource "bunnynet_pullzone_edgerule" "premium_catalog" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["premium"].id
  description = "Expose premium catalog metadata and public preview artwork"
  match_type  = "MatchAny"

  actions = [{
    type       = "DisableTokenAuthentication"
    parameter1 = null
    parameter2 = null
    parameter3 = null
  }]

  # Keep each hostname below Bunny's five-pattern limit; either host admits the same public files.
  triggers = [for host in [
    local.hosts["premium"],
    "${bunnynet_pullzone.public["premium"].name}.${bunnynet_pullzone.public["premium"].cdn_domain}",
    ] : {
    type       = "Url"
    match_type = "MatchAny"
    patterns = [
      "https://${host}/catalog.json",
      "https://${host}/catalog/games.json",
      "https://${host}/catalog/*.avif",
    ]
    parameter1 = null
    parameter2 = null
  }]
}

# Public offers use the same short freshness as channel JSON, independently of hashed assets.
resource "bunnynet_pullzone_edgerule" "catalog_json" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["cdn"].id
  description = "Cache public offer JSON for five minutes at the edge and one minute in browsers"
  match_type  = "MatchAll"
  actions = [
    { type = "OverrideCacheTime", parameter1 = "300", parameter2 = null, parameter3 = null },
    { type = "OverrideBrowserCacheTime", parameter1 = "60", parameter2 = null, parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Cache-Control", parameter2 = "public, max-age=60", parameter3 = null },
  ]
  triggers = [
    { type = "Url", match_type = "MatchAny", patterns = ["https://${local.hosts["cdn"]}/catalog/stripe.json", "https://${bunnynet_pullzone.public["cdn"].name}.${bunnynet_pullzone.public["cdn"].cdn_domain}/catalog/stripe.json"], parameter1 = null, parameter2 = null },
    { type = "StatusCode", match_type = "MatchAny", patterns = ["200", "304"], parameter1 = null, parameter2 = null },
  ]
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

# Redirect runs before HEAD normalization; request-header actions run too late to preserve the method.
resource "bunnynet_pullzone_edgerule" "file_head" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["site"].id
  description = "Route file HEAD to the explicit metadata capability before origin conversion"
  match_type  = "MatchAll"
  priority    = 0
  actions = [
    { type = "Redirect", parameter1 = "https://${local.hosts.site}/api/my/stat?%%{Request.QueryString}", parameter2 = "302", parameter3 = null },
    { type = "OverrideCacheTime", parameter1 = "0", parameter2 = null, parameter3 = null },
    { type = "OverrideBrowserCacheTime", parameter1 = "0", parameter2 = null, parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Cache-Control", parameter2 = "no-store", parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Referrer-Policy", parameter2 = "no-referrer", parameter3 = null },
  ]
  triggers = [
    { type = "RequestMethod", match_type = "MatchAny", patterns = ["HEAD"], parameter1 = null, parameter2 = null },
    { type = "Url", match_type = "MatchAny", patterns = ["*/api/my/files", "*/api/my/files?*"], parameter1 = null, parameter2 = null },
  ]
}

# Reject before Bunny can convert HEAD to GET and consume a one-time Auth token.
resource "bunnynet_pullzone_edgerule" "auth_head" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["site"].id
  description = "Reject HEAD on one-time authentication protocols"
  match_type  = "MatchAll"
  priority    = 0
  actions     = [{ type = "BlockRequest", parameter1 = null, parameter2 = null, parameter3 = null }]
  triggers = [
    { type = "RequestMethod", match_type = "MatchAny", patterns = ["HEAD"], parameter1 = null, parameter2 = null },
    { type = "Url", match_type = "MatchAny", patterns = ["*/api/auth/*"], parameter1 = null, parameter2 = null },
  ]
}

locals {
  desktop_protocol_paths = [
    "/api/mcp",
    "/api/mcp/status",
    "/api/events",
    "/api/editor/cli-import",
    "/api/oauth/authorize",
    "/api/oauth/token",
    "/api/oauth/register",
    "/api/oauth/revoke",
    "/api/oauth/consent",
    "/api/oauth/confirm",
    "/.well-known/oauth-authorization-server/api/oauth",
    "/.well-known/oauth-protected-resource/api/mcp",
  ]
}

# Full URLs keep path prefixes and desktop URLs inside ordinary query values out of this block.
# Bunny ignores query strings in URL triggers. Split by scheme to keep each rule below 5 x 5 patterns.
resource "bunnynet_pullzone_edgerule" "desktop_protocols" {
  for_each = toset(["http", "https"])

  enabled     = true
  pullzone    = bunnynet_pullzone.public["site"].id
  description = "Reject exact desktop-only protocol endpoints (${each.key})"
  match_type  = "MatchAny"
  priority    = 0
  actions     = [{ type = "BlockRequest", parameter1 = null, parameter2 = null, parameter3 = null }]

  triggers = [for patterns in chunklist(flatten([for host in [
    local.hosts.site,
    "${bunnynet_pullzone.public["site"].name}.${bunnynet_pullzone.public["site"].cdn_domain}",
    ] : [for path in local.desktop_protocol_paths : "${each.key}://${host}${path}"]
    ]), 5) : {
    type       = "Url"
    match_type = "MatchAny"
    patterns   = patterns
    parameter1 = null
    parameter2 = null
  }]
}

# Dynamic requests never reach Storage's document fallback or a shared cache.
resource "bunnynet_pullzone_edgerule" "start_server" {
  enabled     = true
  pullzone    = bunnynet_pullzone.public["site"].id
  description = "Forward Start RPC and public protocols to the Node Function"
  match_type  = "MatchAny"
  priority    = 1

  actions = [
    { type = "OriginUrl", parameter1 = "https://${local.hosts.api}%%{Request.Path}", parameter2 = null, parameter3 = null },
    { type = "OverrideCacheTime", parameter1 = "0", parameter2 = null, parameter3 = null },
    { type = "OverrideBrowserCacheTime", parameter1 = "0", parameter2 = null, parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Cache-Control", parameter2 = "no-store", parameter3 = null },
    { type = "SetRequestHeader", parameter1 = "Host", parameter2 = local.hosts.api, parameter3 = null },
    { type = "SetRequestHeader", parameter1 = "X-Forwarded-Host", parameter2 = local.hosts.site, parameter3 = null },
    { type = "SetRequestHeader", parameter1 = "X-Forwarded-Proto", parameter2 = "https", parameter3 = null },
  ]

  # Bunny permits five conditions per rule and five patterns per condition; both levels use OR.
  triggers = [for patterns in [
    ["*/_server", "*/_server?*", "*/_server/*", "*/health", "*/health?*"],
    ["*/api", "*/api?*", "*/api/*"],
    ["*/.well-known", "*/.well-known?*", "*/.well-known/*"],
    ] : {
    type       = "Url"
    match_type = "MatchAny"
    patterns   = patterns
    parameter1 = null
    parameter2 = null
  }]

  depends_on = [bunnynet_pullzone_edgerule.desktop_protocols]
}
