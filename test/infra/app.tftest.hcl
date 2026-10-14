mock_provider "bunnynet" {
  mock_data "bunnynet_dns_zone" {
    defaults = {
      id = 925582
    }
  }
}

mock_provider "neon" {}

run "private_storage_and_live_dns_are_not_exposed" {
  command = plan

  assert {
    condition     = !contains(keys(bunnynet_pullzone.public), "private")
    error_message = "Private uploads must never acquire a public CDN origin."
  }

  assert {
    condition     = alltrue([for zone in bunnynet_storage_zone.app : zone.type == "S3"])
    error_message = "Every storage zone must support S3 from creation; it cannot be enabled later."
  }

  assert {
    condition     = length(bunnynet_dns_record.public) == 0 && length(bunnynet_pullzone_hostname.public) == 0
    error_message = "Infrastructure preparation must not reroute existing websites before a release is published."
  }
}

run "wrong_account_dns_is_rejected" {
  command = plan

  override_data {
    target = data.bunnynet_dns_zone.app
    values = {
      id = 1
    }
  }

  expect_failures = [data.bunnynet_dns_zone.app]
}
