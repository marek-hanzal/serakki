terraform {
  required_providers {
    stripe   = { source = "stripe/stripe", version = "= 0.3.0" }
    script   = { source = "marek-hanzal/script", version = "= 0.2.0" }
    s3sync   = { source = "marek-hanzal/s3sync", version = "= 0.1.3" }
    bunnynet = { source = "BunnyWay/bunnynet", version = "= 0.19.1" }
  }
}

locals {
  source_directory = path.cwd
  config           = { region = "de" }
  name             = "test-${terraform.workspace}"
  distribution     = toset(["public", "premium", "community"])
  public           = setunion(toset(["site", "cdn", "my"]), local.distribution)
  storage          = local.public
  hosts            = { for key in setunion(local.public, toset(["api"])) : key => "${key}.invalid" }
}

variable "build_environment" {
  default = { PATH = "/usr/bin" }
}

provider "s3sync" {
  alias = "cdn"
}

resource "bunnynet_pullzone_hostname" "public" {
  for_each = toset(["cdn"])
  pullzone = bunnynet_pullzone.public[each.key].id
  name     = "cdn.invalid"
}
