locals {
  frontend_targets = toset(["site"])
  publication_assets = { for target, files in local.publication.files : target => {
    for key, file in files : key => file
    if !endswith(key, ".html") && !(contains(local.distribution, target) && (key == "catalog.json" || endswith(key, "/pack.json")))
  } }
  publication_discovery = { for target in local.distribution : target => {
    for key, file in local.publication.files[target] : key => file if key == "catalog.json" || endswith(key, "/pack.json")
  } }
  publication_html = { for target in local.frontend_targets : target => {
    for key, file in local.publication.files[target] : key => file if endswith(key, ".html")
  } }
  cdn_immutable = { for key, file in local.publication_assets.cdn : key => file if startswith(key, "assets/") }
  cdn_mutable   = { for key, file in local.publication_assets.cdn : key => file if !startswith(key, "assets/") }
  cdn_mutable_urls = {
    for key in keys(local.cdn_mutable) : key => "https://${bunnynet_pullzone.public["cdn"].name}.${bunnynet_pullzone.public["cdn"].cdn_domain}/${join("/", [for segment in split("/", key) : replace(urlencode(segment), "+", "%20")])}"
  }
  publication_urls = merge([for target, files in local.publication_discovery : {
    for key in keys(files) : "${target}/${key}" => "https://${bunnynet_pullzone.public[target].name}.${bunnynet_pullzone.public[target].cdn_domain}/${join("/", [for segment in split("/", key) : replace(urlencode(segment), "+", "%20")])}"
  }]...)
}

# Product admission comes from the compiler data source before every static write.
resource "terraform_data" "publication" {
  input = sha256(jsonencode(local.publication))
  lifecycle {
    precondition {
      condition     = local.publication.environment == terraform.workspace
      error_message = "Prepared publication must belong to the selected workspace."
    }
    precondition {
      condition     = alltrue([for key in keys(local.cdn_immutable) : can(regex("^assets/[^/]+-[A-Za-z0-9_-]{8}\\.[A-Za-z0-9]+$", key))])
      error_message = "The immutable assets namespace requires flat bundler filenames with an eight-character content hash."
    }
  }
  depends_on = [neon_custom_branch_domain.api, bunnynet_dns_record.api, bunnynet_pullzone_hostname.public, bunnynet_pullzone_edgerule.cdn_immutable, bunnynet_pullzone_edgerule.premium_catalog, bunnynet_pullzone_edgerule.json, bunnynet_pullzone_edgerule.non_json, bunnynet_pullzone_edgerule.start_server, resend_domain_verification.mail, stripe_product.license]
}

provider "s3sync" {
  alias            = "site"
  source_directory = local.source_directory
  endpoint         = "https://${bunnynet_storage_zone.app["site"].hostname_s3}"
  region           = local.config.region
  access_key       = bunnynet_storage_zone.app["site"].name
  secret_key       = bunnynet_storage_zone.app["site"].password
}

resource "s3sync_files" "site_assets" {
  provider   = s3sync.site
  bucket     = bunnynet_storage_zone.app["site"].name
  files      = local.publication_assets.site
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias            = "cdn"
  source_directory = local.source_directory
  endpoint         = "https://${bunnynet_storage_zone.app["cdn"].hostname_s3}"
  region           = local.config.region
  access_key       = bunnynet_storage_zone.app["cdn"].name
  secret_key       = bunnynet_storage_zone.app["cdn"].password
}

resource "s3sync_files" "cdn_assets" {
  provider   = s3sync.cdn
  bucket     = bunnynet_storage_zone.app["cdn"].name
  files      = local.cdn_immutable
  depends_on = [terraform_data.publication]
}

resource "s3sync_files" "cdn_mutable" {
  provider   = s3sync.cdn
  bucket     = bunnynet_storage_zone.app["cdn"].name
  files      = local.cdn_mutable
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias            = "public"
  source_directory = local.source_directory
  endpoint         = "https://${bunnynet_storage_zone.app["public"].hostname_s3}"
  region           = local.config.region
  access_key       = bunnynet_storage_zone.app["public"].name
  secret_key       = bunnynet_storage_zone.app["public"].password
  # The same provider streams large desktop installers over local uplinks.
  request_timeout_seconds = 3600
}

resource "s3sync_files" "public_assets" {
  provider   = s3sync.public
  bucket     = bunnynet_storage_zone.app["public"].name
  files      = local.publication_assets.public
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias            = "premium"
  source_directory = local.source_directory
  endpoint         = "https://${bunnynet_storage_zone.app["premium"].hostname_s3}"
  region           = local.config.region
  access_key       = bunnynet_storage_zone.app["premium"].name
  secret_key       = bunnynet_storage_zone.app["premium"].password
  # The same provider streams large desktop installers over local uplinks.
  request_timeout_seconds = 3600
}

resource "s3sync_files" "premium_assets" {
  provider   = s3sync.premium
  bucket     = bunnynet_storage_zone.app["premium"].name
  files      = local.publication_assets.premium
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias            = "community"
  source_directory = local.source_directory
  endpoint         = "https://${bunnynet_storage_zone.app["community"].hostname_s3}"
  region           = local.config.region
  access_key       = bunnynet_storage_zone.app["community"].name
  secret_key       = bunnynet_storage_zone.app["community"].password
}

resource "s3sync_files" "community_assets" {
  provider   = s3sync.community
  bucket     = bunnynet_storage_zone.app["community"].name
  files      = local.publication_assets.community
  depends_on = [terraform_data.publication]
}

resource "s3sync_files" "public_discovery" {
  provider   = s3sync.public
  bucket     = bunnynet_storage_zone.app["public"].name
  files      = local.publication_discovery.public
  depends_on = [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.cdn_mutable, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets]
}

resource "s3sync_files" "premium_discovery" {
  provider   = s3sync.premium
  bucket     = bunnynet_storage_zone.app["premium"].name
  files      = local.publication_discovery.premium
  depends_on = [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.cdn_mutable, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets]
}

resource "s3sync_files" "community_discovery" {
  provider   = s3sync.community
  bucket     = bunnynet_storage_zone.app["community"].name
  files      = local.publication_discovery.community
  depends_on = [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.cdn_mutable, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets]
}

resource "s3sync_files" "site_html" {
  provider   = s3sync.site
  bucket     = bunnynet_storage_zone.app["site"].name
  files      = local.publication_html.site
  depends_on = [s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery, terraform_data.stripe_catalog_purge, terraform_data.public_game_catalog_purge, terraform_data.premium_game_catalog_purge, terraform_data.community_game_catalog_purge]
}

action "bunnynet_pullzone_cache_purge" "frontend" {
  for_each = local.frontend_targets
  config { pullzone = bunnynet_pullzone.public[each.key].id }
}

action "bunnynet_url_cache_purge" "cdn" {
  for_each = local.cdn_mutable_urls
  config {
    url        = each.value
    exact_path = true
  }
}

action "bunnynet_url_cache_purge" "discovery" {
  for_each = local.publication_urls
  config {
    url        = each.value
    exact_path = true
  }
}

# Publication changes and drift repairs request invalidation; a tainted failed
# action retries even when the next compiler result is unchanged.
# Bunny's URL action acknowledges an asynchronous purge; CDN propagation is eventual.
resource "terraform_data" "frontend_purge" {
  for_each = local.frontend_targets
  lifecycle {
    replace_triggered_by = [s3sync_files.site_assets, s3sync_files.site_html]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_pullzone_cache_purge.frontend[each.key]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.site_html]
}

# Mutable files share one reconciliation boundary, including remote drift repairs.
# Their exact URL purges leave every content-hashed application asset warm.
resource "terraform_data" "cdn_purge" {
  for_each = local.cdn_mutable_urls
  lifecycle {
    replace_triggered_by = [s3sync_files.cdn_mutable]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.cdn[each.key]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.site_html]
}

resource "terraform_data" "discovery_purge" {
  for_each = local.publication_urls
  lifecycle {
    replace_triggered_by = [s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.discovery[each.key]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.site_html]
}

resource "s3sync_prune" "public" {
  provider    = s3sync.public
  for_each    = { for key, project in local.publication.projects : key => project if project.target == "public" }
  bucket      = bunnynet_storage_zone.app["public"].name
  prefix      = each.value.prefix
  keep        = each.value.keep
  key_pattern = "^[a-f0-9]{64}\\.(avif|ogg)$"
  depends_on  = [terraform_data.frontend_purge, terraform_data.cdn_purge, terraform_data.discovery_purge]
}

resource "s3sync_prune" "premium" {
  provider    = s3sync.premium
  for_each    = { for key, project in local.publication.projects : key => project if project.target == "premium" }
  bucket      = bunnynet_storage_zone.app["premium"].name
  prefix      = each.value.prefix
  keep        = each.value.keep
  key_pattern = "^[a-f0-9]{64}\\.(avif|ogg)$"
  depends_on  = [terraform_data.frontend_purge, terraform_data.cdn_purge, terraform_data.discovery_purge]
}

resource "s3sync_prune" "community" {
  provider    = s3sync.community
  for_each    = { for key, project in local.publication.projects : key => project if project.target == "community" }
  bucket      = bunnynet_storage_zone.app["community"].name
  prefix      = each.value.prefix
  keep        = each.value.keep
  key_pattern = "^[a-f0-9]{64}\\.(avif|ogg)$"
  depends_on  = [terraform_data.frontend_purge, terraform_data.cdn_purge, terraform_data.discovery_purge]
}
