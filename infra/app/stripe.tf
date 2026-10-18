# The provider reads the explicitly supplied SOPS STRIPE_API_KEY; workspace names do not select Stripe modes.
provider "stripe" {}

variable "stripe" {
  description = "Server-only Stripe API key from the selected workspace's SOPS credentials."
  type        = string
  sensitive   = true
  nullable    = false
}

locals {
  stripe_products   = jsondecode(file("${path.module}/../stripe.json")).products
  stripe_currencies = toset(["eur", "usd"])
  stripe_prices = merge({}, [for license, product in local.stripe_products : {
    for currency, amount in product.prices : "${license}/${currency}" => {
      license  = license
      currency = currency
      amount   = amount
    }
  }]...)
}

resource "stripe_product" "license" {
  for_each = local.stripe_products

  name        = each.value.name
  description = each.value.description
  active      = each.value.active
  shippable   = false
  metadata = merge(each.value.metadata, {
    environment = terraform.workspace
  })

  lifecycle {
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
        try(each.value.metadata.kind == "serapack" && length(each.value.metadata.pack) > 0, false) ||
        (each.value.metadata.kind == "service" && !can(each.value.metadata.pack))
      )
      error_message = "Stripe products must declare kind as serapack with an exact pack ID, or service without a pack."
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

output "stripe_products" {
  description = "Stripe product IDs keyed by the exact application license identity."
  value       = { for license, product in stripe_product.license : license => product.id }
}

output "stripe_prices" {
  description = "One-time Stripe Price IDs keyed by exact license/currency."
  value       = { for key, price in stripe_price.license : key => price.id }
}
