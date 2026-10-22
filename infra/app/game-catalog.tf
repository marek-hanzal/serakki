locals {
  game_catalog_script = abspath("${path.module}/game-catalog.mjs")
  game_catalog_revision = sha256(jsonencode({
    api = local.build.programs.api.sha256
    sources = [for source in sort(tolist(fileset("${path.module}/../../src/pack-catalog", "**/*.ts"))) :
      filesha256("${path.module}/../../src/pack-catalog/${source}")
    ]
  }))
  game_catalog_storage = { for channel in local.distribution : channel => {
    url      = "https://${local.hosts[channel]}"
    endpoint = "https://${bunnynet_storage_zone.app[channel].hostname_s3}"
    region   = local.config.region
    bucket   = bunnynet_storage_zone.app[channel].name
    key      = bunnynet_storage_zone.app[channel].password_readonly
  } }
  game_catalog_artifacts = {
    public    = jsondecode(data.script_output.public_game_catalog.stdout)
    premium   = jsondecode(data.script_output.premium_game_catalog.stdout)
    community = jsondecode(data.script_output.community_game_catalog.stdout)
  }
}

# Each read waits for its own managed discovery; every publication still waits
# for all three admissions. File identities stay known when reads defer to apply.
data "script_output" "public_game_catalog" {
  script            = local.game_catalog_script
  sha256            = filesha256(local.game_catalog_script)
  working_directory = local.source_directory
  environment       = var.build_environment
  timeout_seconds   = 120
  stdin = jsonencode({
    output   = ".out/game-catalog/${terraform.workspace}/public.json"
    channel  = "public"
    storage  = local.game_catalog_storage.public
    revision = local.game_catalog_revision
  })
  depends_on = [s3sync_files.public_discovery]
}

data "script_output" "premium_game_catalog" {
  script            = local.game_catalog_script
  sha256            = filesha256(local.game_catalog_script)
  working_directory = local.source_directory
  environment       = var.build_environment
  timeout_seconds   = 120
  stdin = jsonencode({
    output   = ".out/game-catalog/${terraform.workspace}/premium.json"
    channel  = "premium"
    storage  = local.game_catalog_storage.premium
    revision = local.game_catalog_revision
  })
  depends_on = [s3sync_files.premium_discovery]
}

data "script_output" "community_game_catalog" {
  script            = local.game_catalog_script
  sha256            = filesha256(local.game_catalog_script)
  working_directory = local.source_directory
  environment       = var.build_environment
  timeout_seconds   = 120
  stdin = jsonencode({
    output   = ".out/game-catalog/${terraform.workspace}/community.json"
    channel  = "community"
    storage  = local.game_catalog_storage.community
    revision = local.game_catalog_revision
  })
  depends_on = [s3sync_files.community_discovery]
}

resource "s3sync_files" "public_game_catalog" {
  provider = s3sync.public
  bucket   = bunnynet_storage_zone.app["public"].name
  files = {
    "catalog/games.json" = {
      source       = ".out/game-catalog/${terraform.workspace}/public.json"
      sha256       = local.game_catalog_artifacts.public.sha256
      content_type = "application/json; charset=utf-8"
    }
  }
  depends_on = [data.script_output.public_game_catalog, data.script_output.premium_game_catalog, data.script_output.community_game_catalog]
}

resource "s3sync_files" "premium_game_catalog" {
  provider = s3sync.premium
  bucket   = bunnynet_storage_zone.app["premium"].name
  files = {
    "catalog/games.json" = {
      source       = ".out/game-catalog/${terraform.workspace}/premium.json"
      sha256       = local.game_catalog_artifacts.premium.sha256
      content_type = "application/json; charset=utf-8"
    }
  }
  depends_on = [data.script_output.public_game_catalog, data.script_output.premium_game_catalog, data.script_output.community_game_catalog]
}

resource "s3sync_files" "community_game_catalog" {
  provider = s3sync.community
  bucket   = bunnynet_storage_zone.app["community"].name
  files = {
    "catalog/games.json" = {
      source       = ".out/game-catalog/${terraform.workspace}/community.json"
      sha256       = local.game_catalog_artifacts.community.sha256
      content_type = "application/json; charset=utf-8"
    }
  }
  depends_on = [data.script_output.public_game_catalog, data.script_output.premium_game_catalog, data.script_output.community_game_catalog]
}

action "bunnynet_url_cache_purge" "game_catalog" {
  for_each = local.distribution
  config {
    url        = "https://${local.hosts[each.key]}/catalog/games.json"
    exact_path = true
  }
}

resource "terraform_data" "public_game_catalog_purge" {
  lifecycle {
    replace_triggered_by = [s3sync_files.public_game_catalog]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.game_catalog["public"]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.public_game_catalog]
}

resource "terraform_data" "premium_game_catalog_purge" {
  lifecycle {
    replace_triggered_by = [s3sync_files.premium_game_catalog]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.game_catalog["premium"]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.premium_game_catalog]
}

resource "terraform_data" "community_game_catalog_purge" {
  lifecycle {
    replace_triggered_by = [s3sync_files.community_game_catalog]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.game_catalog["community"]]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.community_game_catalog]
}
