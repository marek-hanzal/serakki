mock_provider "bunnynet" {
  mock_resource "bunnynet_storage_zone" {
    defaults = { id = 1, hostname = "storage.invalid", password = "fixture-storage-key" }
  }
  mock_resource "bunnynet_pullzone" {
    defaults = { id = 1, cdn_domain = "b-cdn.net" }
  }
}

variables {
  github = "fixture-github-key"
}

override_data {
  target = data.script_output.downloads
  values = {
    stdout = "{\"public\":[{\"name\":\"serakki-mini-macos-arm64.dmg\",\"id\":123,\"size\":11,\"sha256\":\"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\"}],\"premium\":[{\"name\":\"serakki-macos-arm64.dmg\",\"id\":456,\"size\":22,\"sha256\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\"}]}"
  }
}

run "initial" {
  command = apply
  assert {
    condition = alltrue([for channel in ["public", "premium"] :
      nonsensitive(script_run.downloads[channel].environment.SERAKKI_DOWNLOAD_STORAGE) == "https://storage.invalid/fixture-${channel}/download/" &&
      nonsensitive(script_run.downloads[channel].environment.SERAKKI_DOWNLOAD_FILES) == jsonencode(local.downloads[channel])
    ])
    error_message = "Each edition must receive only its pinned asset metadata and exact download prefix."
  }
}

run "unchanged_apply" {
  command = apply
}

run "unchanged" {
  command = plan
}

run "changed_public" {
  command = plan
  override_data {
    target = data.script_output.downloads
    values = {
      stdout = "{\"public\":[{\"name\":\"serakki-mini-macos-arm64.dmg\",\"id\":789,\"size\":33,\"sha256\":\"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc\"}],\"premium\":[{\"name\":\"serakki-macos-arm64.dmg\",\"id\":456,\"size\":22,\"sha256\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\"}]}"
    }
  }
}

run "changed_public_apply" {
  command = apply
  override_data {
    target = data.script_output.downloads
    values = {
      stdout = "{\"public\":[{\"name\":\"serakki-mini-macos-arm64.dmg\",\"id\":789,\"size\":33,\"sha256\":\"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc\"}],\"premium\":[{\"name\":\"serakki-macos-arm64.dmg\",\"id\":456,\"size\":22,\"sha256\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\"}]}"
    }
  }
}

run "settled" {
  command = plan
  override_data {
    target = data.script_output.downloads
    values = {
      stdout = "{\"public\":[{\"name\":\"serakki-mini-macos-arm64.dmg\",\"id\":789,\"size\":33,\"sha256\":\"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc\"}],\"premium\":[{\"name\":\"serakki-macos-arm64.dmg\",\"id\":456,\"size\":22,\"sha256\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\"}]}"
    }
  }
}
