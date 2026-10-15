# The provider reads STRIPE_API_KEY, mapped from SOPS STRIPE_SECRET_KEY by app plan/apply.
provider "stripe" {}

locals {
  # Keys match the resource identities seeded by 0002-license-seed.ts.
  stripe_products = {
    serakki = {
      name        = "Serakki"
      description = "Access to the full Serakki game."
    }
    studio = {
      name        = "Serakki Studio"
      description = "Access to Serakki Studio for creating and editing game projects."
    }
  }
}

resource "stripe_product" "license" {
  for_each = local.stripe_products

  name        = each.value.name
  description = each.value.description
  active      = true
  shippable   = false
  metadata = {
    license     = each.key
    environment = terraform.workspace
  }
}

output "stripe_products" {
  description = "Stripe product IDs keyed by the exact application license identity."
  value       = { for license, product in stripe_product.license : license => product.id }
}
