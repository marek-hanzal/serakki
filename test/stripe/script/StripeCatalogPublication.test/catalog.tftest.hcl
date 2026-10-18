mock_provider "stripe" {
  mock_resource "stripe_product" {
    defaults = { id = "prod_applied" }
  }
}
override_resource {
  target = stripe_price.license["game/eur"]
  values = { id = "price_eur", type = "one_time" }
}
override_resource {
  target = stripe_price.license["game/usd"]
  values = { id = "price_usd", type = "one_time" }
}
mock_provider "script" {
  mock_data "script_output" {
    defaults = { stdout = "{\"sha256\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\"}" }
  }
}
mock_provider "s3sync" {
  alias = "cdn"
}
mock_provider "bunnynet" {
  mock_resource "bunnynet_storage_zone" {
    defaults = { id = 1 }
  }
  mock_resource "bunnynet_pullzone" {
    defaults = { id = 1, cdn_domain = "b-cdn.net" }
  }
}
override_resource {
  target = bunnynet_pullzone.public["premium"]
  values = { id = 2, cdn_domain = "b-cdn.net" }
}
override_resource {
  target = bunnynet_pullzone.public["my"]
  values = { id = 3 }
}

variables {
  stripe = "unused-mock-key"
}

run "new_product_plan" {
  command = plan
  plan_options {
    target = [s3sync_files.stripe_catalog]
  }
}

run "published_product_projection" {
  command = apply
  plan_options {
    target = [s3sync_files.stripe_catalog]
  }
  assert {
    condition = jsondecode(data.script_output.stripe_catalog.stdin).products == [
      { id = "prod_applied", license = "game", name = "Game", description = "The game.", type = "public", kind = "serapack", pack = "game", prices = [{ id = "price_eur", currency = "eur", amount = local.stripe_products["game"].prices["eur"] }, { id = "price_usd", currency = "usd", amount = local.stripe_products["game"].prices["usd"] }] },
      { id = "prod_applied", license = "studio", name = "Studio", description = "The editor.", type = "premium", kind = "service", prices = [] },
    ]
    error_message = "Inactive Products and native/private fields must not enter the applied public DTO artifact."
  }
  assert {
    condition = length(stripe_price.license) == 2 && alltrue([
      for key, price in stripe_price.license :
      price.product == stripe_product.license["game"].id &&
      price.currency == split("/", key)[1] &&
      price.unit_amount == local.stripe_products["game"].prices[price.currency] && price.billing_scheme == "per_unit" &&
      price.active && length(price.recurring) == 0
    ])
    error_message = "Only the explicitly priced Product may have one-time EUR/USD Prices; explicit zero must survive provider planning."
  }
  assert {
    condition     = s3sync_files.stripe_catalog.files["catalog/stripe.json"].source == ".out/stripe/dev/stripe.json" && s3sync_files.stripe_catalog.files["catalog/stripe.json"].sha256 == "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    error_message = "The CDN object must consume the post-Product artifact checksum and relocatable source."
  }
}

run "premium_catalog_admission" {
  command = apply
  plan_options {
    target = [bunnynet_pullzone_edgerule.premium_catalog, bunnynet_pullzone.public["my"]]
  }
  assert {
    condition = (
      bunnynet_pullzone_edgerule.premium_catalog.enabled &&
      bunnynet_pullzone_edgerule.premium_catalog.pullzone == bunnynet_pullzone.public["premium"].id &&
      bunnynet_pullzone_edgerule.premium_catalog.match_type == "MatchAny" &&
      length(bunnynet_pullzone_edgerule.premium_catalog.triggers) <= 5 &&
      alltrue([for trigger in bunnynet_pullzone_edgerule.premium_catalog.triggers :
        trigger.type == "Url" && trigger.match_type == "MatchAny" && length(trigger.patterns) <= 5
      ]) &&
      length(bunnynet_pullzone_edgerule.premium_catalog.actions) == 1 &&
      bunnynet_pullzone_edgerule.premium_catalog.actions[0].type == "DisableTokenAuthentication"
    )
    error_message = "The Premium exception must use OR at both levels and stay within Bunny's five-condition/five-pattern limits."
  }
  assert {
    condition = toset(flatten(bunnynet_pullzone_edgerule.premium_catalog.triggers[*].patterns)) == toset([
      "https://premium.invalid/catalog.json",
      "https://premium.invalid/catalog/games.json",
      "https://premium.invalid/catalog/*.avif",
      "https://test-dev-premium.b-cdn.net/catalog.json",
      "https://test-dev-premium.b-cdn.net/catalog/games.json",
      "https://test-dev-premium.b-cdn.net/catalog/*.avif",
    ])
    error_message = "Only the existing six host/path exceptions may bypass tokens; pack, media and user paths remain private."
  }
  assert {
    condition     = bunnynet_pullzone.public["premium"].token_auth_enabled && bunnynet_pullzone.public["my"].token_auth_enabled
    error_message = "Premium and user storage must continue requiring tokens by default."
  }
}
