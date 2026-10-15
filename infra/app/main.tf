terraform {
  required_version = "= 1.16.5"

  required_providers {
    bunnynet = {
      source  = "BunnyWay/bunnynet"
      version = "= 0.19.1"
    }
    script = {
      source  = "marek-hanzal/script"
      version = "= 0.1.0"
    }
    neon = {
      source  = "marek-hanzal/neon"
      version = "= 0.17.0-serakki.4"
    }
    resend = {
      source  = "marek-hanzal/resend"
      version = "= 1.0.1-serakki.1"
    }
    random = {
      source  = "hashicorp/random"
      version = "= 3.9.0"
    }
    stripe = {
      source  = "stripe/stripe"
      version = "= 0.3.0"
    }
  }

  backend "s3" {}
}

provider "bunnynet" {}
provider "neon" {}
provider "script" {}
provider "resend" {}

locals {
  config    = jsondecode(file("${path.module}/../app.json"))
  dns       = try(local.config.dns[terraform.workspace], {})
  name      = "${local.config.prefix}-${terraform.workspace}"
  public    = toset(["site", "my", "studio", "game", "pack"])
  storage   = setunion(local.public, toset(["private"]))
  published = toset(try(local.config.published[terraform.workspace], []))
  hosts     = { for key, name in local.dns : key => name == "" ? local.config.domain : "${name}.${local.config.domain}" }
}

output "environment" {
  description = "Public addresses planned for this environment; only published keys receive DNS/TLS bindings."
  value = {
    name      = terraform.workspace
    hosts     = local.hosts
    published = local.published
  }
}

output "storage" {
  description = "S3 connection metadata without passwords. The private zone has no CDN."
  value = {
    for key, zone in bunnynet_storage_zone.app : key => {
      id       = zone.id
      bucket   = zone.name
      endpoint = zone.hostname_s3
      region   = local.config.region
      pullzone = try(bunnynet_pullzone.public[key].id, null)
      cdn      = try("https://${bunnynet_pullzone.public[key].name}.${bunnynet_pullzone.public[key].cdn_domain}", null)
    }
  }
}
