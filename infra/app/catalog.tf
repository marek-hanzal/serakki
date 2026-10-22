locals {
  # Applied Products own native values.
  # Private Stripe fields never enter the artifact.
  stripe_catalog = [for license, product in stripe_product.license : merge({
    id      = product.id
    license = product.metadata.license
    name    = product.name
    consent = jsondecode(file("${path.module}/../stripe.json")).checkout.consent
    type    = product.metadata.type
    kind    = product.metadata.kind
    pack    = product.metadata.pack
    discount = local.stripe_products[license].discount == null ? null : {
      id      = stripe_coupon.license["${license}/${local.stripe_products[license].discount}"].id
      name    = stripe_coupon.license["${license}/${local.stripe_products[license].discount}"].name
      percent = stripe_coupon.license["${license}/${local.stripe_products[license].discount}"].percent_off
    }
    price = local.stripe_products[license].price == null ? null : {
      id     = stripe_price.license[license].id
      amount = stripe_price.license[license].unit_amount
    }
    }, local.stripe_radar == null ? {} : {
    countries = sort([for item in stripe_radar_value_list_item.tax_country : upper(item.value)])
    }, product.description == null ? {} : {
    description = product.description
  }) if product.active && product.metadata.environment == terraform.workspace]
  stripe_catalog_source = ".out/stripe/${terraform.workspace}/stripe.json"
  stripe_catalog_script = abspath("${path.module}/stripe-catalog.mjs")
}

# Product changes defer this disposable local artifact until their apply completes.
# An unchanged plan recreates missing local outputs without cloud writes or Stripe credentials.
data "script_output" "stripe_catalog" {
  script            = local.stripe_catalog_script
  sha256            = filesha256(local.stripe_catalog_script)
  working_directory = local.source_directory
  environment       = var.build_environment
  timeout_seconds   = 60
  stdin = jsonencode({
    output   = "${local.source_directory}/${local.stripe_catalog_source}"
    products = local.stripe_catalog
  })
  depends_on = [stripe_product.license, stripe_price.license, stripe_coupon.license]
}

resource "s3sync_files" "stripe_catalog" {
  provider = s3sync.cdn
  bucket   = bunnynet_storage_zone.app["cdn"].name
  files = {
    "catalog/stripe.json" = {
      source       = local.stripe_catalog_source
      sha256       = jsondecode(data.script_output.stripe_catalog.stdout).sha256
      content_type = "application/json"
    }
  }
  depends_on = [bunnynet_pullzone_hostname.public, bunnynet_pullzone_edgerule.catalog_json]
}

action "bunnynet_url_cache_purge" "stripe_catalog" {
  config {
    url        = "https://${bunnynet_pullzone.public["cdn"].name}.${bunnynet_pullzone.public["cdn"].cdn_domain}/catalog/stripe.json"
    exact_path = true
  }
}

resource "terraform_data" "stripe_catalog_purge" {
  lifecycle {
    replace_triggered_by = [s3sync_files.stripe_catalog]
    action_trigger {
      events     = [after_create]
      actions    = [action.bunnynet_url_cache_purge.stripe_catalog]
      on_failure = taint
    }
  }
  depends_on = [s3sync_files.stripe_catalog]
}
