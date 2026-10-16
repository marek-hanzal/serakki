terraform {
  required_version = "= 1.16.5"

  required_providers {
    archive = {
      source  = "hashicorp/archive"
      version = "= 2.8.1"
    }
    bunnynet = {
      source  = "BunnyWay/bunnynet"
      version = "= 0.19.1"
    }
    s3sync = {
      source  = "marek-hanzal/s3sync"
      version = "= 0.1.2"
    }
    script = {
      source  = "marek-hanzal/script"
      version = "= 0.2.0"
    }
    neon = {
      source  = "marek-hanzal/neon"
      version = "= 0.17.0-serakki.6"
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
  config       = jsondecode(file("${path.module}/../workspace.json"))[terraform.workspace]
  dns          = local.config.dns
  name         = "${local.config.prefix}-${terraform.workspace}"
  distribution = toset(["public", "premium", "community"])
  public       = setunion(toset(["site", "cdn", "my"]), local.distribution)
  storage      = setunion(local.public, toset(["private"]))
  hosts        = { for key, record in local.dns : key => record.name == "" ? local.config.domain : "${record.name}.${local.config.domain}" }
}

output "environment" {
  description = "Public addresses for this environment; every static CDN zone receives DNS/TLS bindings."
  value = {
    name  = terraform.workspace
    hosts = local.hosts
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
