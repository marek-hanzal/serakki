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
  config    = jsondecode(file("${path.module}/../workspace.json"))[terraform.workspace]
  name      = "${local.config.prefix}-${terraform.workspace}"
  site_keys = toset(["site"])
  site_host = local.config.site_label == "" ? local.config.domain : "${local.config.site_label}.${local.config.domain}"
}

output "environment" {
  description = "Public address for this workspace."
  value = {
    name = terraform.workspace
    hosts = {
      site = local.site_host
    }
  }
}

output "storage" {
  description = "Public website storage and pull zone metadata without credentials."
  value = {
    site = {
      id       = bunnynet_storage_zone.app["site"].id
      bucket   = bunnynet_storage_zone.app["site"].name
      endpoint = bunnynet_storage_zone.app["site"].hostname_s3
      region   = local.config.region
      pullzone = bunnynet_pullzone.public["site"].id
      cdn      = "https://${bunnynet_pullzone.public["site"].name}.${bunnynet_pullzone.public["site"].cdn_domain}"
    }
  }
}
