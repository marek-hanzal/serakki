variable "publish_binaries" {
  description = "Require local installers for normal deployment; false is valid only with hosted publication targets."
  type        = bool
  default     = true
  nullable    = false
}

locals {
  download_names = {
    for channel, edition in { public = "serakki-mini", premium = "serakki" } : channel => [
      "${edition}-x64.AppImage",
      "${edition}-arm64.dmg",
      "${edition}-x64.exe",
    ]
  }
  download_files = {
    for channel, names in local.download_names : channel => {
      for name in names : name => {
        source = ".out/release/${name}"
        sha256 = var.publish_binaries ? filesha256("${local.source_directory}/.out/release/${name}") : sha256("")
      }
    }
  }
  download_urls = merge([for channel, names in local.download_names : {
    for name in names : "${channel}/${name}" => "https://${bunnynet_pullzone.public[channel].name}.${bunnynet_pullzone.public[channel].cdn_domain}/download/${name}"
  }]...)
}

# Plan requires the complete local matrix. Apply rechecks every source hash;
# refresh compares acknowledged remote bodies and schedules drift repairs.
resource "s3sync_files" "download_public" {
  provider    = s3sync.public
  bucket      = bunnynet_storage_zone.app["public"].name
  prefix      = "download/"
  files       = local.download_files.public
  concurrency = 2
  lifecycle {
    precondition {
      condition     = var.publish_binaries
      error_message = "Skipping binaries requires the hosted-only targets selected by argc deploy --skip-binaries."
    }
    precondition {
      condition     = alltrue([for file in values(local.download_files.public) : file.sha256 != sha256("")])
      error_message = "Mini installers must be nonempty; run argc deploy for the target workspace."
    }
  }
  depends_on = [bunnynet_pullzone_edgerule.downloads]
}

resource "s3sync_files" "download_premium" {
  provider    = s3sync.premium
  bucket      = bunnynet_storage_zone.app["premium"].name
  prefix      = "download/"
  files       = local.download_files.premium
  concurrency = 2
  lifecycle {
    precondition {
      condition     = var.publish_binaries
      error_message = "Skipping binaries requires the hosted-only targets selected by argc deploy --skip-binaries."
    }
    precondition {
      condition     = alltrue([for file in values(local.download_files.premium) : file.sha256 != sha256("")])
      error_message = "Serakki installers must be nonempty; run argc deploy for the target workspace."
    }
  }
  depends_on = [bunnynet_pullzone_edgerule.downloads]
}

action "bunnynet_url_cache_purge" "download_public" {
  for_each = toset(local.download_names.public)
  config {
    url        = local.download_urls["public/${each.key}"]
    exact_path = true
  }
}

# The manifest hash also replaces existing purge records on first S3 Sync adoption;
# replace_triggered_by alone reacts only to later provider updates and drift repairs.
resource "terraform_data" "download_public_purge" {
  for_each         = toset(local.download_names.public)
  triggers_replace = sha256(jsonencode(local.download_files.public))
  lifecycle {
    replace_triggered_by = [s3sync_files.download_public]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.download_public[each.key]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.download_public]
}

action "bunnynet_url_cache_purge" "download_premium" {
  for_each = toset(local.download_names.premium)
  config {
    url        = local.download_urls["premium/${each.key}"]
    exact_path = true
  }
}

resource "terraform_data" "download_premium_purge" {
  for_each         = toset(local.download_names.premium)
  triggers_replace = sha256(jsonencode(local.download_files.premium))
  lifecycle {
    replace_triggered_by = [s3sync_files.download_premium]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.download_premium[each.key]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.download_premium]
}

# Fixed filenames must revalidate in browsers; exact CDN purges follow successful transfers.
resource "bunnynet_pullzone_edgerule" "downloads" {
  for_each    = local.download_names
  enabled     = true
  pullzone    = bunnynet_pullzone.public[each.key].id
  description = "Revalidate mutable desktop installers"
  match_type  = "MatchAll"
  actions = [
    { type = "OverrideCacheTime", parameter1 = "300", parameter2 = null, parameter3 = null },
    { type = "OverrideBrowserCacheTime", parameter1 = "0", parameter2 = null, parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Cache-Control", parameter2 = "max-age=0, must-revalidate", parameter3 = null },
    { type = "SetResponseHeader", parameter1 = "Content-Disposition", parameter2 = "attachment", parameter3 = null },
  ]
  triggers = [
    { type = "Url", match_type = "MatchAny", patterns = ["https://${local.hosts[each.key]}/download/*", "https://${bunnynet_pullzone.public[each.key].name}.${bunnynet_pullzone.public[each.key].cdn_domain}/download/*"], parameter1 = null, parameter2 = null },
    { type = "StatusCode", match_type = "MatchAny", patterns = ["200", "206", "304"], parameter1 = null, parameter2 = null },
  ]
}
