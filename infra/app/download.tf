variable "github" {
  description = "GitHub Contents read credential for private release assets; supplied by gh auth token."
  type        = string
  sensitive   = true
  nullable    = false
}

locals {
  download_script   = abspath("${path.module}/../downloads.mjs")
  download_revision = sha256(join("", [for source in sort(tolist(fileset("${path.module}/../../src/release-download", "**/*.ts"))) : filesha256("${path.module}/../../src/release-download/${source}")]))
  download_names = {
    for channel, edition in { public = "serakki-mini", premium = "serakki" } : channel => [
      "${edition}-linux-arm64.AppImage", "${edition}-linux-x64.AppImage",
      "${edition}-macos-arm64.dmg", "${edition}-macos-arm64.zip",
      "${edition}-windows-x64.exe", "${edition}-windows-x64.zip",
    ]
  }
  downloads = jsondecode(data.script_output.downloads.stdout)
  download_urls = merge([for channel, names in local.download_names : {
    for name in names : "${channel}/${name}" => "https://${bunnynet_pullzone.public[channel].name}.${bunnynet_pullzone.public[channel].cdn_domain}/download/${name}"
  }]...)
}

# Metadata only; a saved plan pins IDs, byte lengths and SHA-256 values before apply.
data "script_output" "downloads" {
  script            = local.download_script
  sha256            = filesha256(local.download_script)
  working_directory = local.source_directory
  environment       = { GH_TOKEN = var.github }
  stdin             = jsonencode(local.download_names)
  timeout_seconds   = 60
}

# The native Storage checksum skips both GH GET and Bunny PUT, even without local cache/state.
# Read is invocation-only: an external deletion is repaired by replacing this invocation.
resource "script_run" "downloads" {
  for_each          = local.download_names
  script            = local.download_script
  sha256            = filesha256(local.download_script)
  working_directory = local.source_directory
  timeout_seconds   = 3600
  environment = {
    GH_TOKEN                  = var.github
    SERAKKI_DOWNLOAD_REVISION = local.download_revision
    SERAKKI_DOWNLOAD_FILES    = jsonencode(local.downloads[each.key])
    SERAKKI_DOWNLOAD_STORAGE  = "https://${bunnynet_storage_zone.app[each.key].hostname}/${bunnynet_storage_zone.app[each.key].name}/download/"
    SERAKKI_DOWNLOAD_KEY      = bunnynet_storage_zone.app[each.key].password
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

resource "terraform_data" "download_public_purge" {
  for_each = toset(local.download_names.public)
  lifecycle {
    replace_triggered_by = [script_run.downloads["public"]]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.download_public[each.key]]
      on_failure = taint
    }
  }
  depends_on = [script_run.downloads["public"]]
}

action "bunnynet_url_cache_purge" "download_premium" {
  for_each = toset(local.download_names.premium)
  config {
    url        = local.download_urls["premium/${each.key}"]
    exact_path = true
  }
}

resource "terraform_data" "download_premium_purge" {
  for_each = toset(local.download_names.premium)
  lifecycle {
    replace_triggered_by = [script_run.downloads["premium"]]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.download_premium[each.key]]
      on_failure = taint
    }
  }
  depends_on = [script_run.downloads["premium"]]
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
