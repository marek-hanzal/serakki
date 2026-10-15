terraform {
  required_version = "= 1.16.5"

  required_providers {
    bunnynet = {
      source  = "BunnyWay/bunnynet"
      version = "= 0.19.1"
    }
  }

  backend "s3" {}
}

provider "bunnynet" {}

locals {
  state = jsondecode(file("${path.module}/../backend.json"))
  # Bootstrap inspects the single DNS zone shared by application environments.
  dns = one(distinct([for config in values(jsondecode(file("${path.module}/../app.json"))) : {
    domain = config.domain
    id     = config.dns_zone_id
  }]))
}

variable "state_zone_id" {
  description = "Existing private S3 state zone created by argc infra-bootstrap-create."
  type        = number
}

import {
  to = bunnynet_storage_zone.state
  id = tostring(var.state_zone_id)
}

resource "bunnynet_storage_zone" "state" {
  name                = local.state.bucket
  region              = upper(local.state.region)
  replication_regions = []
  zone_tier           = "Standard"
  type                = "S3"

  lifecycle {
    precondition {
      condition     = terraform.workspace == "default"
      error_message = "The state zone belongs only to the bootstrap default workspace."
    }
  }
}

# The live zone, website and mail records predate this infrastructure.
# Read them without taking ownership of their settings or existing records.
data "bunnynet_dns_zone" "app" {
  domain = local.dns.domain

  lifecycle {
    postcondition {
      condition     = self.id == local.dns.id
      error_message = "The Bunny account does not contain the expected Serakki DNS zone."
    }
  }
}

output "dns" {
  description = "Existing Bunny DNS zone; this bootstrap does not modify its records."
  value = {
    id          = data.bunnynet_dns_zone.app.id
    domain      = data.bunnynet_dns_zone.app.domain
    nameservers = [data.bunnynet_dns_zone.app.nameserver1, data.bunnynet_dns_zone.app.nameserver2]
  }
}
