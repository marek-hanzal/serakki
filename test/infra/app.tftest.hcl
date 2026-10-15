mock_provider "bunnynet" {
  mock_resource "bunnynet_storage_zone" {
    defaults = { id = 100 }
  }
  mock_resource "bunnynet_pullzone" {
    defaults = { id = 200 }
  }

  mock_data "bunnynet_dns_zone" {
    defaults = {
      id = 925582
    }
  }
}

mock_provider "neon" {}

# Neither plan nor mocked apply is allowed to launch the migration program.
mock_provider "script" {}

run "private_storage_stays_private_and_s3_enabled" {
  command = plan

  assert {
    condition     = !contains(keys(bunnynet_pullzone.public), "private")
    error_message = "Private uploads must never acquire a public CDN origin."
  }

  assert {
    condition     = alltrue([for zone in bunnynet_storage_zone.app : zone.type == "S3"])
    error_message = "Every storage zone must support S3 from creation; it cannot be enabled later."
  }
}

run "wrong_account_dns_is_rejected" {
  command = plan

  override_data {
    target = data.bunnynet_dns_zone.app
    values = {
      id = 1
    }
  }

  expect_failures = [data.bunnynet_dns_zone.app]
}

run "pack_delivery_is_closed_except_its_exact_public_prefix" {
  command = apply

  assert {
    condition     = bunnynet_pullzone.public["pack"].token_auth_enabled && bunnynet_pullzone.public["pack"].cors_enabled && contains(bunnynet_pullzone.public["pack"].cors_extensions, "json")
    error_message = "Pack manifests/media require token protection by default and browser CORS."
  }

  assert {
    condition     = bunnynet_pullzone_edgerule.public_packs.enabled && bunnynet_pullzone_edgerule.public_packs.action == "DisableTokenAuthentication" && bunnynet_pullzone_edgerule.public_packs.pullzone == bunnynet_pullzone.public["pack"].id
    error_message = "The anonymous exception must belong only to the pack pull zone."
  }

  assert {
    condition = length(bunnynet_pullzone_edgerule.public_packs.triggers) == 1 && bunnynet_pullzone_edgerule.public_packs.triggers[0].type == "Url" && bunnynet_pullzone_edgerule.public_packs.triggers[0].match_type == "MatchAny" && toset(bunnynet_pullzone_edgerule.public_packs.triggers[0].patterns) == toset([
        "https://${local.hosts.pack}/public/*",
        "https://${bunnynet_pullzone.public["pack"].name}.${bunnynet_pullzone.public["pack"].cdn_domain}/public/*",
      ]) && bunnynet_pullzone_edgerule.public_packs.triggers[0].parameter1 == null && bunnynet_pullzone_edgerule.public_packs.triggers[0].parameter2 == null
    error_message = "Anonymous delivery must match only /public/* on exact zone hosts, never a nested protected path."
  }

  assert {
    condition     = alltrue([for key, zone in bunnynet_pullzone.public : key == "pack" || !zone.token_auth_enabled])
    error_message = "Application documents must remain publicly readable."
  }
}

run "migration_execution_is_mocked" {
  command = apply

  assert {
    condition     = script_run.migration.sha256 == filesha256(local.migration_program)
    error_message = "The migration gate must receive the exact prepared artifact hash."
  }

  assert {
    condition     = toset(nonsensitive(keys(script_run.migration.environment))) == toset(["DATABASE_URL"])
    error_message = "Only the explicit database connection may enter the migration child environment."
  }
}

run "auth_settings_stay_in_the_requested_environment" {
  command = apply

  assert {
    condition = neon_branch_auth_config.app.project_id == neon_branch_auth.app.project_id && neon_branch_auth_config.app.branch_id == neon_branch_auth.app.branch_id && neon_branch_auth_config.app.database_name == neon_branch_auth.app.database_name
    error_message = "Settings must configure the already-managed Auth integration."
  }

  assert {
    condition = neon_branch_auth_config.app.trusted_domains == toset(terraform.workspace == "dev" ? ["https://my.dev.serakki.dev", "https://game.dev.serakki.dev", "https://studio.dev.serakki.dev"] : ["https://my.serakki.dev", "https://game.serakki.dev", "https://studio.serakki.dev"]) && neon_branch_auth_config.app.allow_localhost == (terraform.workspace == "dev")
    error_message = "Auth must trust only this environment's product origins, with localhost restricted to dev."
  }

  assert {
    condition = neon_branch_auth_config.app.magic_link.enabled && neon_branch_auth_config.app.magic_link.expires_in_minutes == 15 && !neon_branch_auth_config.app.magic_link.disable_sign_up
    error_message = "Magic links must allow registration and expire after 15 minutes."
  }
}
