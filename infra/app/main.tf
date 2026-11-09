terraform {
  required_version = "= 1.17.1"

  required_providers {
    bunnynet = {
      source  = "BunnyWay/bunnynet"
      version = "= 0.19.1"
    }
    s3sync = {
      source  = "marek-hanzal/s3sync"
      version = "= 0.1.3"
    }
    script = {
      source  = "marek-hanzal/script"
      version = "= 0.2.0"
    }
    resend = {
      source  = "marek-hanzal/resend"
      version = "= 1.0.1-serakki.1"
    }
  }

  backend "s3" {}
}

provider "bunnynet" {}
provider "script" {}
provider "resend" {}

locals {
  config  = jsondecode(file("${path.module}/../workspace.json"))[terraform.workspace]
  dns     = local.config.dns
  name    = "${local.config.prefix}-${terraform.workspace}"
  public  = toset(["site"])
  storage = local.public
  hosts   = { for key, record in local.dns : key => record.name == "" ? local.config.domain : "${record.name}.${local.config.domain}" }
}

output "environment" {
  description = "Public addresses for this environment; every static CDN zone receives DNS/TLS bindings."
  value = {
    name  = terraform.workspace
    hosts = local.hosts
  }
}

output "storage" {
  description = "Public website storage and pull zone metadata without credentials."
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
