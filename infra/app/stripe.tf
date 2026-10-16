# The provider reads the explicitly supplied SOPS STRIPE_API_KEY; workspace names do not select Stripe modes.
provider "stripe" {}

variable "stripe" {
  description = "Server-only Stripe API key from the selected workspace's SOPS credentials."
  type        = string
  sensitive   = true
  nullable    = false
}

locals {
  stripe_products = jsondecode(file("${path.module}/../stripe.json")).products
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

output "stripe_products" {
  description = "Stripe product IDs keyed by the exact application license identity."
  value       = { for license, product in stripe_product.license : license => product.id }
}
