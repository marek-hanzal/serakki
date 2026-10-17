terraform {
  required_providers {
    bunnynet = { source = "BunnyWay/bunnynet", version = "= 0.19.1" }
  }
}

locals {
  config       = { region = "de" }
  name         = "test-${terraform.workspace}"
  distribution = toset(["public", "premium", "community"])
  public       = setunion(toset(["site", "cdn", "my"]), local.distribution)
  storage      = local.public
  hosts        = { for key in setunion(local.public, toset(["api"])) : key => "${key}.invalid" }
}
