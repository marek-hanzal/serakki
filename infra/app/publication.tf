variable "web_deployment" {
  description = "Absolute path to the locally admitted, credential-free hosted file manifest."
  type        = string
}

locals {
  publication      = jsondecode(file(var.web_deployment))
  frontend_targets = toset(["site", "my", "studio", "game"])
  publication_assets = { for target, files in local.publication.files : target => {
    for key, file in files : key => file
    if !endswith(key, ".html") && !(contains(local.distribution, target) && (key == "catalog.json" || endswith(key, "/pack.json"))) && !(target == "public" && startswith(key, "publication-receipts/"))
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

# Admission precedes every static write, including manual infra-apply of prepared files.
resource "terraform_data" "publication" {
  input = filesha256(var.web_deployment)
  lifecycle {
    precondition {
      condition     = local.publication.environment == terraform.workspace
      error_message = "Prepared publication must belong to the selected workspace."
    }
  }
  depends_on = [neon_custom_branch_domain.api, bunnynet_dns_record.api, bunnynet_pullzone_hostname.public, bunnynet_pullzone_edgerule.premium_catalog, bunnynet_pullzone_edgerule.json, bunnynet_pullzone_edgerule.non_json, resend_domain_verification.mail, stripe_product.license]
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
  alias      = "my"
  endpoint   = "https://${bunnynet_storage_zone.app["my"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["my"].name
  secret_key = bunnynet_storage_zone.app["my"].password
}

resource "s3sync_files" "my_assets" {
  provider   = s3sync.my
  bucket     = bunnynet_storage_zone.app["my"].name
  files      = local.publication_assets.my
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias      = "studio"
  endpoint   = "https://${bunnynet_storage_zone.app["studio"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["studio"].name
  secret_key = bunnynet_storage_zone.app["studio"].password
}

resource "s3sync_files" "studio_assets" {
  provider   = s3sync.studio
  bucket     = bunnynet_storage_zone.app["studio"].name
  files      = local.publication_assets.studio
  depends_on = [terraform_data.publication]
}

provider "s3sync" {
  alias      = "game"
  endpoint   = "https://${bunnynet_storage_zone.app["game"].hostname_s3}"
  region     = local.config.region
  access_key = bunnynet_storage_zone.app["game"].name
  secret_key = bunnynet_storage_zone.app["game"].password
}

resource "s3sync_files" "game_assets" {
  provider   = s3sync.game
  bucket     = bunnynet_storage_zone.app["game"].name
  files      = local.publication_assets.game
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

resource "s3sync_files" "receipt" {
  provider   = s3sync.public
  bucket     = bunnynet_storage_zone.app["public"].name
  files      = { (local.publication.receipt) = local.publication.files.public[local.publication.receipt] }
  depends_on = [s3sync_files.site_assets, s3sync_files.my_assets, s3sync_files.studio_assets, s3sync_files.game_assets, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets]
}

resource "s3sync_files" "public_discovery" {
  provider   = s3sync.public
  bucket     = bunnynet_storage_zone.app["public"].name
  files      = local.publication_discovery.public
  depends_on = [s3sync_files.receipt]
}

resource "s3sync_files" "premium_discovery" {
  provider   = s3sync.premium
  bucket     = bunnynet_storage_zone.app["premium"].name
  files      = local.publication_discovery.premium
  depends_on = [s3sync_files.receipt]
}

resource "s3sync_files" "community_discovery" {
  provider   = s3sync.community
  bucket     = bunnynet_storage_zone.app["community"].name
  files      = local.publication_discovery.community
  depends_on = [s3sync_files.receipt]
}

resource "s3sync_files" "site_html" {
  provider   = s3sync.site
  bucket     = bunnynet_storage_zone.app["site"].name
  files      = local.publication_html.site
  depends_on = [s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery]
}

resource "s3sync_files" "my_html" {
  provider   = s3sync.my
  bucket     = bunnynet_storage_zone.app["my"].name
  files      = local.publication_html.my
  depends_on = [s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery]
}

resource "s3sync_files" "studio_html" {
  provider   = s3sync.studio
  bucket     = bunnynet_storage_zone.app["studio"].name
  files      = local.publication_html.studio
  depends_on = [s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery]
}

resource "s3sync_files" "game_html" {
  provider   = s3sync.game
  bucket     = bunnynet_storage_zone.app["game"].name
  files      = local.publication_html.game
  depends_on = [s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery]
}

action "bunnynet_pullzone_cache_purge" "frontend" {
  for_each = local.frontend_targets
  config { pullzone = bunnynet_pullzone.public[each.key].id }
}

action "bunnynet_url_cache_purge" "discovery" {
  for_each = local.publication_urls
  config {
    url        = each.value
    exact_path = true
  }
}

# Re-run on every apply, including recovery after a failed invalidation.
# Bunny's URL action acknowledges an asynchronous purge; CDN propagation is eventual.
resource "terraform_data" "frontend_purge" {
  for_each         = local.frontend_targets
  triggers_replace = [timestamp()]
  lifecycle {
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_pullzone_cache_purge.frontend[each.key]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.site_html, s3sync_files.my_html, s3sync_files.studio_html, s3sync_files.game_html]
}

resource "terraform_data" "discovery_purge" {
  for_each         = local.publication_urls
  triggers_replace = [timestamp()]
  lifecycle {
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.discovery[each.key]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.site_html, s3sync_files.my_html, s3sync_files.studio_html, s3sync_files.game_html]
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
