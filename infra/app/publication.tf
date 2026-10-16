locals {
  frontend_targets = toset(["site"])
  app_targets      = toset(["site", "cdn"])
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
  }
  depends_on = [neon_custom_branch_domain.api, bunnynet_dns_record.api, bunnynet_pullzone_hostname.public, bunnynet_pullzone_edgerule.premium_catalog, bunnynet_pullzone_edgerule.json, bunnynet_pullzone_edgerule.non_json, bunnynet_pullzone_edgerule.start_server, resend_domain_verification.mail, stripe_product.license]
}

provider "s3sync" {
  alias      = "site"
  endpoint   = "https://${bunnynet_storage_zone.app["site"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["site"].name
  secret_key = bunnynet_storage_zone.app["site"].password
}

resource "s3sync_files" "site_assets" {
  provider   = s3sync.site
  bucket     = bunnynet_storage_zone.app["site"].name
  files      = local.publication_assets.site
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias      = "cdn"
  endpoint   = "https://${bunnynet_storage_zone.app["cdn"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["cdn"].name
  secret_key = bunnynet_storage_zone.app["cdn"].password
}

resource "s3sync_files" "cdn_assets" {
  provider   = s3sync.cdn
  bucket     = bunnynet_storage_zone.app["cdn"].name
  files      = local.publication_assets.cdn
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias      = "public"
  endpoint   = "https://${bunnynet_storage_zone.app["public"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["public"].name
  secret_key = bunnynet_storage_zone.app["public"].password
}

resource "s3sync_files" "public_assets" {
  provider   = s3sync.public
  bucket     = bunnynet_storage_zone.app["public"].name
  files      = local.publication_assets.public
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias      = "premium"
  endpoint   = "https://${bunnynet_storage_zone.app["premium"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["premium"].name
  secret_key = bunnynet_storage_zone.app["premium"].password
}

resource "s3sync_files" "premium_assets" {
  provider   = s3sync.premium
  bucket     = bunnynet_storage_zone.app["premium"].name
  files      = local.publication_assets.premium
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias      = "community"
  endpoint   = "https://${bunnynet_storage_zone.app["community"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["community"].name
  secret_key = bunnynet_storage_zone.app["community"].password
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
  depends_on = [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets]
}

resource "s3sync_files" "premium_discovery" {
  provider   = s3sync.premium
  bucket     = bunnynet_storage_zone.app["premium"].name
  files      = local.publication_discovery.premium
  depends_on = [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets]
}

resource "s3sync_files" "community_discovery" {
  provider   = s3sync.community
  bucket     = bunnynet_storage_zone.app["community"].name
  files      = local.publication_discovery.community
  depends_on = [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets]
}

resource "s3sync_files" "site_html" {
  provider   = s3sync.site
  bucket     = bunnynet_storage_zone.app["site"].name
  files      = local.publication_html.site
  depends_on = [s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery]
}

action "bunnynet_pullzone_cache_purge" "frontend" {
  for_each = local.app_targets
  config { pullzone = bunnynet_pullzone.public[each.key].id }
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
  for_each = local.app_targets
  lifecycle {
    replace_triggered_by = [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.site_html]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_pullzone_cache_purge.frontend[each.key]]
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
  depends_on  = [terraform_data.frontend_purge, terraform_data.discovery_purge]
}

resource "s3sync_prune" "premium" {
  provider    = s3sync.premium
  for_each    = { for key, project in local.publication.projects : key => project if project.target == "premium" }
  bucket      = bunnynet_storage_zone.app["premium"].name
  prefix      = each.value.prefix
  keep        = each.value.keep
  key_pattern = "^[a-f0-9]{64}\\.(avif|ogg)$"
  depends_on  = [terraform_data.frontend_purge, terraform_data.discovery_purge]
}

resource "s3sync_prune" "community" {
  provider    = s3sync.community
  for_each    = { for key, project in local.publication.projects : key => project if project.target == "community" }
  bucket      = bunnynet_storage_zone.app["community"].name
  prefix      = each.value.prefix
  keep        = each.value.keep
  key_pattern = "^[a-f0-9]{64}\\.(avif|ogg)$"
  depends_on  = [terraform_data.frontend_purge, terraform_data.discovery_purge]
}
