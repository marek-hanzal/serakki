locals {
  stripe_radar      = try(local.config.radar, null)
  stripe_tax_script = abspath("${path.module}/stripe-tax-countries.mjs")
}

data "script_output" "stripe_tax_countries" {
  count             = local.stripe_radar == null ? 0 : 1
  script            = local.stripe_tax_script
  sha256            = filesha256(local.stripe_tax_script)
  working_directory = local.source_directory
  environment       = var.build_environment
  timeout_seconds   = 30
}

resource "stripe_radar_value_list" "tax_countries" {
  count     = local.stripe_radar == null ? 0 : 1
  alias     = "serakki_tax_countries"
  name      = "Serakki Managed Payments tax countries"
  item_type = "country"
  metadata = {
    environment = terraform.workspace
    source      = jsondecode(data.script_output.stripe_tax_countries[0].stdout).source
  }
  lifecycle {
    precondition {
      condition     = local.stripe_radar.seller == "CZ"
      error_message = "Tax coverage admission currently supports only the reviewed Czech seller policy."
    }
    postcondition {
      condition     = self.livemode == local.stripe_radar.live
      error_message = "Radar list mode does not match the explicitly configured Stripe mode."
    }
  }
}

resource "stripe_radar_value_list_item" "tax_country" {
  for_each   = local.stripe_radar == null ? toset([]) : toset(jsondecode(data.script_output.stripe_tax_countries[0].stdout).countries)
  value_list = stripe_radar_value_list.tax_countries[0].id
  # Stripe canonicalizes country values; the provider does not normalize configuration.
  value = lower(each.key)
}

output "stripe_tax_countries" {
  description = "Applied tax-covered billing countries; Dashboard Block rule references the stable list alias."
  value = local.stripe_radar == null ? null : {
    list      = stripe_radar_value_list.tax_countries[0].id
    alias     = stripe_radar_value_list.tax_countries[0].alias
    countries = sort([for item in stripe_radar_value_list_item.tax_country : upper(item.value)])
  }
}
