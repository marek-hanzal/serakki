# The provider reads the explicitly supplied SOPS STRIPE_API_KEY; workspace names do not select Stripe modes.
provider "stripe" {}

variable "stripe" {
  description = "Server-only Stripe API key from the selected workspace's SOPS credentials."
  type        = string
  sensitive   = true
  nullable    = false
}

variable "stripe_public" {
  description = "Stripe publishable key returned only with an account-bound Checkout Session."
  type        = string
  sensitive   = true
  nullable    = false
  default     = ""
}

locals {
  stripe_features = jsondecode(file("${path.module}/../stripe.json")).features
  stripe_products = jsondecode(file("${path.module}/../stripe.json")).products
  stripe_product_features = merge({}, [for code, product in local.stripe_products : {
    for feature in product.features : "${code}/${feature}" => { code = code, feature = feature }
  }]...)
  stripe_currencies = toset(["eur", "usd"])
  stripe_prices = merge({}, [for license, product in local.stripe_products : {
    for currency, amount in product.prices : "${license}/${currency}" => {
      license  = license
      currency = currency
      amount   = amount
    }
  }]...)
  stripe_discounts = merge({}, [for license, product in local.stripe_products : {
    for name, discount in product.discounts : "${license}/${name}" => {
      license = license
      name    = discount.name
      percent = discount.percent
    }
  }]...)
}

resource "stripe_entitlements_feature" "access" {
  for_each   = local.stripe_features
  name       = each.value.name
  lookup_key = each.key
  metadata   = { environment = terraform.workspace }
  lifecycle {
    precondition {
      condition     = length(trimspace(each.key)) > 0 && length(each.key) <= 80
      error_message = "Features need an exact nonblank lookup key of at most 80 characters."
    }
  }
}

resource "stripe_product_feature" "access" {
  for_each            = local.stripe_product_features
  product             = stripe_product.license[each.value.code].id
  entitlement_feature = stripe_entitlements_feature.access[each.value.feature].id
}

resource "stripe_product" "license" {
  for_each = local.stripe_products

  name        = each.value.name
  description = each.value.description
  active      = each.value.active
  shippable   = false
  tax_code    = each.value.tax_code
  metadata = merge(each.value.metadata, {
    environment = terraform.workspace
  })

  lifecycle {
    precondition {
      condition     = contains(["development", "early-access", "released"], each.value.stage)
      error_message = "Products must declare a local stage: development, early-access or released."
    }
    precondition {
      condition     = length(each.value.features) == length(toset(each.value.features)) && alltrue([for feature in each.value.features : contains(keys(local.stripe_features), feature)])
      error_message = "Products must explicitly assign unique defined Features."
    }
    precondition {
      condition     = length(each.value.prices) == 0 || toset(keys(each.value.prices)) == local.stripe_currencies
      error_message = "A price offer must explicitly include every supported currency (EUR and USD); an empty map means no offer."
    }
    precondition {
      condition = alltrue([for amount in each.value.prices : try(
        amount != null && amount == tonumber(amount) && amount >= 0 && floor(amount) == amount,
        false
      )])
      error_message = "Prices must be explicit nonnegative integer amounts in cents; missing, null or string amounts never mean free."
    }
    precondition {
      condition     = each.value.metadata.license == each.key
      error_message = "Stripe product keys must match their exact license identity."
    }
    precondition {
      condition     = contains(["public", "premium"], each.value.metadata.type)
      error_message = "Stripe products must declare metadata.type as public or premium."
    }
    precondition {
      condition = (
        contains(["application", "serapack"], each.value.metadata.kind) &&
        try(length(trimspace(each.value.metadata.pack)) > 0, false)
      )
      error_message = "Stripe products must declare application or serapack kind with their exact base content pack ID."
    }
    precondition {
      condition = alltrue([for name, discount in each.value.discounts : try(
        length(trimspace(name)) > 0 &&
        length(trimspace(discount.name)) > 0 &&
        discount.percent != null && discount.percent == tonumber(discount.percent) &&
        discount.percent > 0 && discount.percent <= 100 &&
        floor(discount.percent) == discount.percent,
        false
      )])
      error_message = "Named discounts require a nonblank key and name and an explicit integer percentage between 1 and 100."
    }
    precondition {
      condition     = each.value.discount == null || (try(contains(keys(each.value.discounts), each.value.discount), false) && length(each.value.prices) > 0)
      error_message = "The automatic discount must select a defined key on this priced Product; null selects the regular price."
    }
  }
}

resource "stripe_price" "license" {
  for_each = local.stripe_prices

  product        = stripe_product.license[each.value.license].id
  currency       = each.value.currency
  unit_amount    = each.value.amount
  billing_scheme = "per_unit"
  active         = stripe_product.license[each.value.license].active

  lifecycle {
    create_before_destroy = true
  }
}

resource "stripe_coupon" "license" {
  for_each = local.stripe_discounts

  name        = each.value.name
  percent_off = each.value.percent
  duration    = "once"
  applies_to {
    products = [stripe_product.license[each.value.license].id]
  }
  metadata = { environment = terraform.workspace }

  lifecycle {
    create_before_destroy = true
  }
}

# The endpoint URL is configuration, not a Function output: its secret must be available before deployment.
resource "stripe_webhook_endpoint" "licenses" {
  url         = "https://${local.hosts.api}/api/stripe/webhook"
  api_version = "2026-09-30.endive"
  enabled_events = [
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "charge.refunded",
    "refund.created",
    "refund.updated",
    "refund.failed",
    "charge.dispute.created",
    "charge.dispute.updated",
    "charge.dispute.closed",
    "charge.dispute.funds_reinstated",
    "charge.dispute.funds_withdrawn",
  ]
  description = "Serakki ${terraform.workspace} license synchronization"
  metadata    = { environment = terraform.workspace }
}

output "stripe_features" {
  description = "Native Feature IDs keyed by exact application capability."
  value       = { for key, feature in stripe_entitlements_feature.access : key => feature.id }
}

output "stripe_products" {
  description = "Stripe product IDs keyed by the exact application license identity."
  value       = { for license, product in stripe_product.license : license => product.id }
}

output "stripe_prices" {
  description = "One-time Stripe Price IDs keyed by exact license/currency."
  value       = { for key, price in stripe_price.license : key => price.id }
}

output "stripe_discounts" {
  description = "Prepared Checkout Coupon IDs keyed by exact license/discount; the published offer selects the automatic one."
  value       = { for license, coupon in stripe_coupon.license : license => coupon.id }
}
