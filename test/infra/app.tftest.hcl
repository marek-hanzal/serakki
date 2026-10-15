mock_provider "s3sync" { alias = "site" }
mock_provider "s3sync" { alias = "cdn" }
mock_provider "s3sync" { alias = "public" }
mock_provider "s3sync" { alias = "premium" }
mock_provider "s3sync" { alias = "community" }

mock_provider "bunnynet" {
  mock_resource "bunnynet_storage_zone" {
    defaults = { id = 100 }
  }
  mock_resource "bunnynet_pullzone" {
    defaults = { id = 200, token_auth_key = "fixture-other-zone-key" }
  }

  mock_data "bunnynet_dns_zone" {
    defaults = {
      id = 925582
    }
  }
}

mock_provider "neon" {}

mock_provider "stripe" {}

override_resource {
  target = stripe_product.license["serakki"]
  values = { id = "prod_fixture_serakki" }
}

override_resource {
  target = stripe_product.license["studio"]
  values = { id = "prod_fixture_studio" }
}

mock_provider "random" {
  mock_resource "random_password" {
    defaults = { result = "fixture-auth-session-secret" }
  }
}

provider "resend" {
  api_key = "fixture-resend-key"
}

# Neither plan nor mocked apply is allowed to launch the migration program.
mock_provider "script" {}

override_resource {
  target = bunnynet_storage_zone.app["public"]
  values = { id = 101, password_readonly = "fixture-public-readonly-key", password = "fixture-public-write-key", hostname_s3 = "de-s3.storage.bunnycdn.com" }
}
override_resource {
  target = bunnynet_storage_zone.app["premium"]
  values = { id = 102, password_readonly = "fixture-premium-readonly-key", password = "fixture-premium-write-key", hostname_s3 = "de-s3.storage.bunnycdn.com" }
}
override_resource {
  target = bunnynet_storage_zone.app["community"]
  values = { id = 103, password_readonly = "fixture-community-readonly-key", password = "fixture-community-write-key", hostname_s3 = "de-s3.storage.bunnycdn.com" }
}

override_resource {
  target = bunnynet_pullzone.public["premium"]
  values = { id = 202, token_auth_key = "fixture-premium-key" }
}

run "initialize_mail_before_planning_returned_dns" {
  command = apply
  plan_options {
    target = [resend_domain.mail, resend_api_key.auth]
  }
}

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

run "publication_keeps_discovery_and_receipt_out_of_ordinary_uploads" {
  command = apply

  assert {
    condition = alltrue([for files in [s3sync_files.site_assets.files, s3sync_files.cdn_assets.files, s3sync_files.public_assets.files, s3sync_files.premium_assets.files, s3sync_files.community_assets.files] : alltrue([for key in keys(files) : !endswith(key, ".html") && key != "catalog.json" && !endswith(key, "/pack.json") && !startswith(key, "publication-receipts/")])])
    error_message = "Ordinary uploads cannot expose HTML, mutable discovery or readiness receipts before their dependency barriers."
  }

  assert {
    condition = toset(keys(s3sync_files.receipt.files)) == toset([local.publication.receipt]) && alltrue([for files in [s3sync_files.public_discovery.files, s3sync_files.premium_discovery.files, s3sync_files.community_discovery.files] : toset(keys(files)) == toset(["catalog.json", "project/pack.json"])])
    error_message = "The receipt stage publishes only this build's receipt; channel discovery owns only current catalogs and pack documents."
  }

  assert {
    condition = alltrue([for files in [s3sync_files.site_html.files] : toset(keys(files)) == toset(["index.html", "_shell.html"])])
    error_message = "Frontend entrypoints and SPA shells must stay in the final file-upload stage."
  }
}

run "cleanup_is_scoped_to_admitted_project_media" {
  command = apply

  assert {
    condition = alltrue([for resources in [s3sync_prune.public, s3sync_prune.premium, s3sync_prune.community] : length(resources) == 1 && alltrue([for key, resource in resources : resource.prefix == local.publication.projects[key].prefix && resource.keep == toset(local.publication.projects[key].keep) && resource.key_pattern == "^[a-f0-9]{64}\\.(avif|ogg)$"])])
    error_message = "Cleanup authority is limited to current admitted project prefixes and flat lowercase hash-named AVIF/Ogg media."
  }

  assert {
    condition = alltrue([for resource in [s3sync_files.site_assets, s3sync_files.cdn_assets, s3sync_files.public_assets, s3sync_files.premium_assets, s3sync_files.community_assets, s3sync_files.receipt, s3sync_files.public_discovery, s3sync_files.premium_discovery, s3sync_files.community_discovery, s3sync_files.site_html] : !resource.delete_on_destroy])
    error_message = "Removing publication resources must retain files; deletion belongs only to explicit project cleanup."
  }
}

run "spa_fallback_stays_with_start_application_shells" {
  command = apply

  assert {
    condition = alltrue([
      for target in ["site"] :
      bunnynet_storage_zone.app[target].custom_404_file_path == "/_shell.html" &&
      bunnynet_storage_zone.app[target].rewrite_404_to_200
    ])
    error_message = "Start applications require their emitted shell as the extensionless navigation fallback."
  }

  assert {
    condition = alltrue([
      for target in ["cdn", "private", "public", "premium", "community"] :
      bunnynet_storage_zone.app[target].custom_404_file_path == null &&
      !bunnynet_storage_zone.app[target].rewrite_404_to_200
    ])
    error_message = "Application assets, private storage and distribution media must retain real 404 responses."
  }
}

run "static_domains_follow_their_exact_cdn_zones" {
  command = apply

  override_resource {
    target = bunnynet_pullzone.public["cdn"]
    values = { id = 201 }
  }

  assert {
    condition     = toset(keys(bunnynet_dns_record.public)) == toset(keys(bunnynet_pullzone.public)) && toset(keys(bunnynet_pullzone_hostname.public)) == toset(keys(bunnynet_pullzone.public))
    error_message = "Every static CDN zone must have its own DNS record and HTTPS hostname."
  }

  assert {
    condition     = alltrue([for key, hostname in bunnynet_pullzone_hostname.public : hostname.pullzone == bunnynet_pullzone.public[key].id && hostname.name == local.hosts[key] && hostname.tls_enabled && hostname.force_ssl])
    error_message = "Each declared HTTPS hostname must stay attached to its exact CDN zone."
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

run "distribution_channels_keep_premium_isolated" {
  command = apply

  assert {
    condition = bunnynet_pullzone.public["premium"].token_auth_enabled && alltrue([for key, zone in bunnynet_pullzone.public : key == "premium" || !zone.token_auth_enabled])
    error_message = "Premium requires tokens by default; public/community and documents stay anonymous."
  }

  assert {
    condition = alltrue([for channel in ["public", "premium", "community"] : bunnynet_pullzone.public[channel].cors_enabled && contains(bunnynet_pullzone.public[channel].cors_extensions, "json") && bunnynet_pullzone.public[channel].origin.storagezone == bunnynet_storage_zone.app[channel].id])
    error_message = "Every distribution host must serve only its own storage origin with manifest/media CORS."
  }

  assert {
    condition = length(toset([for channel in ["public", "premium", "community"] : bunnynet_storage_zone.app[channel].id])) == 3 && !contains(keys(bunnynet_storage_zone.app), "pack")
    error_message = "Distribution must have three independent origins and retire the mixed pack zone."
  }
}

run "premium_exposes_only_catalog_metadata_and_artwork" {
  command = apply

  assert {
    condition = bunnynet_pullzone_edgerule.premium_catalog.enabled && bunnynet_pullzone_edgerule.premium_catalog.pullzone == bunnynet_pullzone.public["premium"].id && bunnynet_pullzone_edgerule.premium_catalog.match_type == "MatchAll" && length(bunnynet_pullzone_edgerule.premium_catalog.actions) == 1 && bunnynet_pullzone_edgerule.premium_catalog.actions[0].type == "DisableTokenAuthentication"
    error_message = "Only the premium catalog rule may bypass that zone's token authentication."
  }

  assert {
    condition = length(bunnynet_pullzone_edgerule.premium_catalog.triggers) == 1 && bunnynet_pullzone_edgerule.premium_catalog.triggers[0].type == "Url" && bunnynet_pullzone_edgerule.premium_catalog.triggers[0].match_type == "MatchAny" && toset(bunnynet_pullzone_edgerule.premium_catalog.triggers[0].patterns) == toset([
      "https://${local.hosts["premium"]}/catalog.json",
      "https://${local.hosts["premium"]}/catalog/*.avif",
      "https://${bunnynet_pullzone.public["premium"].name}.${bunnynet_pullzone.public["premium"].cdn_domain}/catalog.json",
      "https://${bunnynet_pullzone.public["premium"].name}.${bunnynet_pullzone.public["premium"].cdn_domain}/catalog/*.avif",
    ])
    error_message = "Only the exact catalog and reserved public AVIF preview paths on both HTTPS premium hosts may be anonymous."
  }
}

run "premium_signing_configuration_stays_in_the_api" {
  command = apply

  assert {
    condition = bunnynet_pullzone.public["premium"].block_root_path && !bunnynet_pullzone.public["premium"].token_auth_ip_validation
    error_message = "Premium closes the root path and accepts path-scoped tokens without IP binding."
  }

  assert {
    condition = neon_function.api.environment_variables.SERAKKI_PREMIUM_KEY == bunnynet_pullzone.public["premium"].token_auth_key && neon_function.api.environment_variables.SERAKKI_PREMIUM_KEY == "fixture-premium-key" && issensitive(neon_function.api.environment_variables.SERAKKI_PREMIUM_KEY)
    error_message = "Only the API runtime receives the exact sensitive signing key of this workspace's premium pull zone."
  }

  assert {
    condition = alltrue([for channel in ["public", "premium", "community"] : neon_function.api.environment_variables["SERAKKI_${upper(channel)}_ORIGIN"] == "https://${local.hosts[channel]}"])
    error_message = "The future catalog provider needs all three exact distribution origins from the same environment."
  }

  assert {
    condition = !strcontains(jsonencode({ environment = output.environment, storage = output.storage, api = output.api }), "fixture-premium-key")
    error_message = "Public infrastructure metadata must not expose the premium signing key."
  }
}

run "catalog_storage_credentials_stay_readonly_and_api_only" {
  command = apply

  assert {
    condition = issensitive(neon_function.api.environment_variables.SERAKKI_CATALOG_STORAGE) && jsondecode(neon_function.api.environment_variables.SERAKKI_CATALOG_STORAGE) == [for channel in ["public", "premium", "community"] : {
      url      = "https://${local.hosts[channel]}"
      endpoint = "https://de-s3.storage.bunnycdn.com"
      region   = local.config.region
      bucket   = bunnynet_storage_zone.app[channel].name
      key      = "fixture-${channel}-readonly-key"
    }]
    error_message = "The API receives only exact same-environment CDN/storage pairs with each zone's sensitive read-only key."
  }

  assert {
    condition = length(toset([for channel in jsondecode(neon_function.api.environment_variables.SERAKKI_CATALOG_STORAGE) : channel.key])) == 3 && alltrue([for channel in ["public", "premium", "community"] : !strcontains(neon_function.api.environment_variables.SERAKKI_CATALOG_STORAGE, "fixture-${channel}-write-key") && !strcontains(jsonencode({ environment = output.environment, storage = output.storage, api = output.api }), "fixture-${channel}-readonly-key")])
    error_message = "Catalog listing cannot reuse write credentials or expose its three independent read-only keys in public outputs."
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

run "stripe_products_preserve_license_identity_and_environment" {
  command = apply

  assert {
    condition = output.stripe_products == {
      serakki = "prod_fixture_serakki"
      studio  = "prod_fixture_studio"
    }
    error_message = "The paid catalog must map only Serakki and Studio to their exact Stripe product IDs."
  }

  assert {
    condition = alltrue([
      for license, product in stripe_product.license :
      product.metadata.license == license && product.metadata.environment == terraform.workspace
    ])
    error_message = "Every Stripe product must retain its exact application license identity and workspace."
  }
}

run "auth_settings_stay_in_the_requested_environment" {
  command = apply

  assert {
    condition = neon_branch_auth_config.app.project_id == neon_branch_auth.app.project_id && neon_branch_auth_config.app.branch_id == neon_branch_auth.app.branch_id && neon_branch_auth_config.app.database_name == neon_branch_auth.app.database_name
    error_message = "Settings must configure the already-managed Auth integration."
  }

  assert {
    condition = neon_branch_auth_config.app.trusted_domains == toset(terraform.workspace == "dev" ? ["https://dev.serakki.dev", "https://api.dev.serakki.dev", "https://serakki.localhost:1355"] : ["https://serakki.dev", "https://api.serakki.dev"]) && neon_branch_auth_config.app.allow_localhost == (terraform.workspace == "dev")
    error_message = "Auth must trust only this environment's product origins, with localhost restricted to dev."
  }

  assert {
    condition = neon_branch_auth_config.app.magic_link.enabled && neon_branch_auth_config.app.magic_link.expires_in_minutes == 15 && !neon_branch_auth_config.app.magic_link.disable_sign_up
    error_message = "Magic links must allow registration and expire after 15 minutes."
  }

  assert {
    condition = neon_branch_auth_config.app.email_provider.sender_email == (terraform.workspace == "dev" ? "auth@dev.serakki.dev" : "auth@serakki.dev") && neon_branch_auth_config.app.email_provider.password == resend_api_key.auth.token && resend_api_key.auth.domain_id == resend_domain.mail.id && resend_api_key.auth.permission == "sending_access"
    error_message = "Auth SMTP must use only its environment's sender and domain-restricted Resend key."
  }

  assert {
    condition = neon_function.api.environment_variables.SERAKKI_AUTH_SECRET == random_password.auth_session.result && neon_function.api.environment_variables.SERAKKI_APP_ORIGIN == "https://${local.hosts.site}" && !contains(keys(output.api), "SERAKKI_AUTH_SECRET")
    error_message = "Only the API runtime receives the private session signing secret."
  }
}

run "mail_dns_preserves_returned_type_value_and_priority" {
  command = apply

  assert {
    condition = bunnynet_dns_record.public["site"].type == "PullZone" && bunnynet_dns_record.public["site"].pullzone_id == bunnynet_pullzone.public["site"].id && bunnynet_dns_record.public["site"].value == bunnynet_pullzone.public["site"].name && bunnynet_dns_record.public["site"].name == bunnynet_dns_record.mail["Receiving:MX:${local.mail_domain}"].name
    error_message = "The shared website/mail hostname must use its exact native Pull Zone alias so an incoming MX can coexist."
  }

  assert {
    condition = resend_domain.mail.name == (terraform.workspace == "dev" ? "dev.serakki.dev" : "serakki.dev") && resend_domain.mail.sending == "enabled" && resend_domain.mail.receiving == "enabled"
    error_message = "Each environment must own its exact domain for sending and receiving."
  }

  assert {
    condition = length(bunnynet_dns_record.mail) == length(resend_domain.mail.records) && length(bunnynet_dns_record.mail) == 6 && bunnynet_dns_record.mail["DKIM:CNAME:selector-a._domainkey.${local.mail_domain}"].name == (terraform.workspace == "dev" ? "selector-a._domainkey.dev" : "selector-a._domainkey") && bunnynet_dns_record.mail["DKIM:CNAME:selector-a._domainkey.${local.mail_domain}"].value == "a.dkim.resend.example" && bunnynet_dns_record.mail["SPF:MX:send.${local.mail_domain}"].priority == 10 && bunnynet_dns_record.mail["Receiving:MX:${local.mail_domain}"].name == local.dns.site.name && bunnynet_dns_record.mail["Receiving:MX:${local.mail_domain}"].priority == 10
    error_message = "Bunny must publish actual Resend record types, values and MX priorities with names relative to the existing zone."
  }
}

run "distribution_defaults_keep_long_cache_and_frontends_short" {
  command = apply

  assert {
    condition = alltrue([
      for channel in ["public", "premium", "community"] :
      bunnynet_pullzone.public[channel].cache_enabled && !bunnynet_pullzone.public[channel].cache_errors &&
      bunnynet_pullzone.public[channel].cache_expiration_time == 31536000 &&
      bunnynet_pullzone.public[channel].cache_expiration_time_browser == 31536000
    ])
    error_message = "Only distribution zones default to one-year edge/browser caching; error caching stays disabled."
  }

  assert {
    condition = alltrue([
      for target in ["site", "cdn"] :
      bunnynet_pullzone.public[target].cache_expiration_time == 300 &&
      bunnynet_pullzone.public[target].cache_expiration_time_browser == 60
    ]) && !contains(keys(bunnynet_pullzone.public), "private")
    error_message = "Frontends retain five-minute edge/one-minute browser caching; private storage has no CDN."
  }
}

run "json_overrides_edge_and_browser_cache_without_immutable" {
  command = apply

  assert {
    condition = toset(keys(bunnynet_pullzone_edgerule.json)) == toset(["public", "premium", "community"]) && alltrue([
      for key, rule in bunnynet_pullzone_edgerule.json :
      rule.enabled && rule.pullzone == bunnynet_pullzone.public[key].id && rule.match_type == "MatchAll" && length(rule.actions) == 3 &&
      rule.actions[0].type == "OverrideCacheTime" && rule.actions[0].parameter1 == "300" &&
      rule.actions[1].type == "OverrideBrowserCacheTime" && rule.actions[1].parameter1 == "60" &&
      rule.actions[2].type == "SetResponseHeader" && rule.actions[2].parameter1 == "Cache-Control" &&
      rule.actions[2].parameter2 == "${key == "premium" ? "private" : "public"}, max-age=60"
    ])
    error_message = "Every distribution zone must explicitly cache JSON at the edge for five minutes and in browsers for one minute, without immutable or any auth bypass."
  }

  assert {
    condition = alltrue([
      for rule in bunnynet_pullzone_edgerule.json :
      length(rule.triggers) == 1 && rule.triggers[0].type == "UrlExtension" &&
      rule.triggers[0].match_type == "MatchAny" && rule.triggers[0].patterns == tolist(["json"])
    ])
    error_message = "One hostname-independent extension condition must cover pack, catalog, health and receipt JSON on both CDN hostnames."
  }
}

run "non_json_headers_preserve_visibility_without_overriding_json" {
  command = apply

  assert {
    condition = toset(keys(bunnynet_pullzone_edgerule.non_json)) == toset(["public", "premium", "community"]) && alltrue([
      for key, rule in bunnynet_pullzone_edgerule.non_json :
      rule.enabled && rule.pullzone == bunnynet_pullzone.public[key].id && rule.match_type == "MatchAll" && length(rule.actions) == 1 &&
      rule.actions[0].type == "SetResponseHeader" && rule.actions[0].parameter1 == "Cache-Control" &&
      rule.actions[0].parameter2 == "${key == "premium" ? "private" : "public"}, max-age=31536000, immutable" &&
      length(rule.triggers) == 1 && rule.triggers[0].type == "UrlExtension" &&
      rule.triggers[0].match_type == "MatchNone" && rule.triggers[0].patterns == tolist(["json"])
    ])
    error_message = "Non-JSON retains public/private immutable browser caching; its complementary condition must never overwrite short JSON headers or disable token authentication."
  }
}

run "edge_conditions_stay_within_the_bunny_pattern_limit" {
  command = apply

  assert {
    condition = alltrue([
      for rule in concat(values(bunnynet_pullzone_edgerule.json), values(bunnynet_pullzone_edgerule.non_json), [bunnynet_pullzone_edgerule.premium_catalog]) :
      alltrue([for trigger in rule.triggers : length(trigger.patterns) <= 5])
    ])
    error_message = "Bunny accepts at most five pattern values in any condition, including the Premium catalog exception."
  }
}

run "start_transport_keeps_same_origin_authority_outside_static_fallback" {
  command = apply

  assert {
    condition = !bunnynet_pullzone.public["site"].block_post_requests && !bunnynet_pullzone.public["site"].strip_cookies && bunnynet_pullzone_edgerule.start_server.pullzone == bunnynet_pullzone.public["site"].id && bunnynet_pullzone_edgerule.start_server.priority == 0 && bunnynet_pullzone_edgerule.start_server.actions[0].type == "OriginUrl" && bunnynet_pullzone_edgerule.start_server.actions[0].parameter1 == "https://${local.hosts.api}%%{Request.Path}" && bunnynet_pullzone_edgerule.start_server.actions[1].type == "OverrideCacheTime" && bunnynet_pullzone_edgerule.start_server.actions[1].parameter1 == "0"
    error_message = "Same-origin Start RPC/auth must preserve POST/cookies and route directly to an uncached dynamic origin."
  }
  assert {
    condition = bunnynet_pullzone_edgerule.start_server.match_type == "MatchAny" && alltrue([for trigger in bunnynet_pullzone_edgerule.start_server.triggers : length(trigger.patterns) <= 5 && trigger.type == "Url" && trigger.match_type == "MatchAny"]) && toset(flatten([for trigger in bunnynet_pullzone_edgerule.start_server.triggers : trigger.patterns])) == toset(["*/_server", "*/_server?*", "*/_server/*", "*/api", "*/api?*", "*/api/*", "*/.well-known", "*/.well-known?*", "*/.well-known/*", "*/health", "*/health?*"]) && bunnynet_pullzone.public["cdn"].cors_enabled && !bunnynet_storage_zone.app["cdn"].rewrite_404_to_200
    error_message = "RPC/protocol paths must bypass Storage fallback while app chunks receive CORS and real 404s."
  }
}
