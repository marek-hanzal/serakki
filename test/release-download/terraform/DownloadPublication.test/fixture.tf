terraform {
  required_providers {
    script   = { source = "marek-hanzal/script", version = "= 0.2.0" }
    bunnynet = { source = "BunnyWay/bunnynet", version = "= 0.19.1" }
  }
}

locals {
  source_directory = abspath(path.module)
  hosts            = { public = "public.invalid", premium = "premium.invalid" }
}

resource "bunnynet_storage_zone" "app" {
  for_each            = toset(["public", "premium"])
  name                = "fixture-${each.key}"
  region              = "DE"
  replication_regions = []
  zone_tier           = "Standard"
}

resource "bunnynet_pullzone" "public" {
  for_each = toset(["public", "premium"])
  name     = "fixture-${each.key}"
  origin {
    type        = "StorageZone"
    storagezone = bunnynet_storage_zone.app[each.key].id
  }
  routing {
    tier  = "Standard"
    zones = ["EU"]
  }
}
