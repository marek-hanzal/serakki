mock_provider "stripe" {
  mock_resource "stripe_entitlements_feature" {
    defaults = { active = true }
  }
  mock_resource "stripe_product" {
    defaults = { id = "prod_applied" }
  }
  mock_resource "stripe_webhook_endpoint" {
    defaults = { id = "we_fixture", secret = "whsec_fixture_private", status = "enabled", livemode = false }
  }
}
override_resource {
  target = stripe_entitlements_feature.access["mini"]
  values = { id = "feat_mini" }
}
override_resource {
  target = stripe_entitlements_feature.access["serakki"]
  values = { id = "feat_serakki" }
}
override_resource {
  target = stripe_entitlements_feature.access["studio"]
  values = { id = "feat_studio" }
}
override_resource {
  target = stripe_entitlements_feature.access["desktop-mini"]
  values = { id = "feat_desktop_mini" }
}
override_resource {
  target = stripe_entitlements_feature.access["desktop-serakki"]
  values = { id = "feat_desktop_serakki" }
}
override_resource {
  target = stripe_product.license["serakki"]
  values = { id = "prod_full" }
}
override_resource {
  target = stripe_price.license["serakki-mini/eur"]
  values = { id = "price_mini_eur", type = "one_time" }
}
override_resource {
  target = stripe_price.license["serakki-mini/usd"]
  values = { id = "price_mini_usd", type = "one_time" }
}
override_resource {
  target = stripe_price.license["serakki/eur"]
  values = { id = "price_full_eur", type = "one_time" }
}
override_resource {
  target = stripe_price.license["serakki/usd"]
  values = { id = "price_full_usd", type = "one_time" }
}
override_resource {
  target = stripe_coupon.license["serakki/early-birds"]
  values = { id = "coupon_birds" }
}
override_resource {
  target = stripe_coupon.license["serakki/early-access"]
  values = { id = "coupon_access" }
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

run "checkout_webhook_admission" {
  command = apply
  plan_options {
    target = [stripe_webhook_endpoint.licenses]
  }
  assert {
    condition = (
      stripe_webhook_endpoint.licenses.url == "https://api.invalid/api/stripe/webhook" &&
      stripe_webhook_endpoint.licenses.api_version == "2026-09-30.endive" &&
      toset(stripe_webhook_endpoint.licenses.enabled_events) == toset([
        "checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed",
        "charge.refunded", "refund.created", "refund.updated", "refund.failed",
        "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed", "charge.dispute.funds_reinstated", "charge.dispute.funds_withdrawn"
      ]) &&
      stripe_webhook_endpoint.licenses.metadata.environment == "dev" &&
      issensitive(stripe_webhook_endpoint.licenses.secret)
    )
    error_message = "The workspace webhook must preserve the native sensitive secret and subscribe to Checkout, refund and dispute settlement nudges."
  }
}

run "published_product_projection" {
  command = apply
  plan_options {
    target = [s3sync_files.stripe_catalog]
  }
  assert {
    condition = jsonencode(jsondecode(data.script_output.stripe_catalog.stdin).products) == jsonencode([
      {
        id     = "prod_full", license = "serakki", name = "Serakki", description = local.stripe_products["serakki"].description, type = "premium", kind = "application", pack = "serakki", stage = local.stripe_products["serakki"].stage,
        prices = [{ id = "price_full_eur", currency = "eur", amount = local.stripe_products["serakki"].prices["eur"] }, { id = "price_full_usd", currency = "usd", amount = local.stripe_products["serakki"].prices["usd"] }],
        discount = local.stripe_products["serakki"].discount == null ? null : {
          id      = local.stripe_products["serakki"].discount == "early-birds" ? "coupon_birds" : "coupon_access"
          name    = local.stripe_products["serakki"].discounts[local.stripe_products["serakki"].discount].name
          percent = local.stripe_products["serakki"].discounts[local.stripe_products["serakki"].discount].percent
        }
      },
      {
        id     = "prod_applied", license = "serakki-mini", name = "Serakki Mini", description = local.stripe_products["serakki-mini"].description, type = "public", kind = "application", pack = "serakki-mini", discount = null, stage = local.stripe_products["serakki-mini"].stage,
        prices = [{ id = "price_mini_eur", currency = "eur", amount = 0 }, { id = "price_mini_usd", currency = "usd", amount = 0 }]
      },
    ])
    error_message = "Inactive Products and native/private fields must not enter the applied public DTO artifact."
  }
  assert {
    condition = alltrue([for license, product in stripe_product.license :
      product.active == local.stripe_products[license].active &&
      !contains(keys(product.metadata), "stage")
    ])
    error_message = "Local release stage must neither change native Product activity nor enter Stripe metadata."
  }
  assert {
    condition = length(stripe_price.license) == 4 && alltrue([
      for key, price in stripe_price.license :
      price.product == stripe_product.license[local.stripe_prices[key].license].id &&
      price.currency == split("/", key)[1] &&
      price.unit_amount == local.stripe_products[local.stripe_prices[key].license].prices[price.currency] && price.billing_scheme == "per_unit" &&
      price.active && length(price.recurring) == 0
    ])
    error_message = "Both editions need exact one-time EUR/USD prices; Mini zero and the full price must survive provider planning."
  }
  assert {
    condition = length(stripe_coupon.license) == 2 && alltrue([
      for key, coupon in stripe_coupon.license :
      coupon.applies_to[0].products == tolist(["prod_full"]) &&
      coupon.percent_off == local.stripe_discounts[key].percent &&
      coupon.name == local.stripe_discounts[key].name &&
      coupon.duration == "once"
    ])
    error_message = "Both named discounts must remain prepared and apply only to full Serakki."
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

run "native_feature_assignments" {
  command = apply
  plan_options { target = [stripe_product_feature.access] }
  assert {
    condition = length(stripe_entitlements_feature.access) == 7 && toset(keys(stripe_product_feature.access)) == toset([
      "serakki-mini/mini", "serakki-mini/desktop-mini", "serakki-mini/serapack-mini",
      "serakki/serakki", "serakki/serapack-serakki", "serakki/mini", "serakki/serapack-mini", "serakki/studio", "serakki/desktop-serakki"
      ]) && alltrue([
      for key, assignment in stripe_product_feature.access : assignment.product == stripe_product.license[local.stripe_product_features[key].code].id && assignment.entitlement_feature == stripe_entitlements_feature.access[local.stripe_product_features[key].feature].id
    ])
    error_message = "Full Serakki must include Mini runtime and content; each edition must retain only its own desktop Feature with exact native Product assignments."
  }
}
