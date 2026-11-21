locals {
  assets = { for key, file in local.files : key => file if !endswith(key, ".html") }
  html   = { for key, file in local.files : key => file if endswith(key, ".html") }
}

resource "terraform_data" "publication" {
  input = sha256(jsonencode(local.files))
  lifecycle {
    precondition {
      condition     = alltrue([for path in ["index.html", "board-demo/index.html", "production-demo/index.html", "studio-demo/index.html"] : contains(keys(local.files), path)])
      error_message = "Build the Web and its demo pages before planning publication."
    }
    precondition {
      condition     = alltrue([for key in keys(local.assets) : can(regex("^assets/[^/]+-[A-Za-z0-9_-]{8}\\.[A-Za-z0-9]+$", key)) if startswith(key, "assets/")])
      error_message = "The immutable assets namespace requires flat bundler filenames with an eight-character content hash."
    }
  }
  depends_on = [bunnynet_pullzone_edgerule.cdn_immutable, bunnynet_pullzone_edgerule.noindex]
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
  files      = local.assets
  depends_on = [terraform_data.publication]
}

resource "s3sync_files" "site_html" {
  provider   = s3sync.site
  bucket     = bunnynet_storage_zone.app["site"].name
  files      = local.html
  depends_on = [s3sync_files.site_assets]
}

action "bunnynet_pullzone_cache_purge" "frontend" {
  config { pullzone = bunnynet_pullzone.public["site"].id }
}

resource "terraform_data" "frontend_purge" {
  lifecycle {
    replace_triggered_by = [s3sync_files.site_assets, s3sync_files.site_html]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_pullzone_cache_purge.frontend]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.site_html]
}
