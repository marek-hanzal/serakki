mock_provider "bunnynet" {
  mock_resource "bunnynet_storage_zone" {
    defaults = { id = 1 }
  }
  mock_resource "bunnynet_pullzone" {
    defaults = { id = 1, cdn_domain = "b-cdn.net" }
  }
}

override_resource {
  target = bunnynet_pullzone.public["site"]
  values = { id = 2, cdn_domain = "b-cdn.net" }
}

run "exact_desktop_admission" {
  command = apply

  assert {
    condition = alltrue([for rule in values(bunnynet_pullzone_edgerule.desktop_protocols) :
      rule.enabled && rule.pullzone == bunnynet_pullzone.public["site"].id &&
      rule.match_type == "MatchAny" && rule.priority < bunnynet_pullzone_edgerule.start_server.priority &&
      length(rule.actions) == 1 && rule.actions[0].type == "BlockRequest" &&
      length(rule.triggers) <= 5 && alltrue([for trigger in rule.triggers :
        trigger.type == "Url" && trigger.match_type == "MatchAny" && length(trigger.patterns) <= 5
      ])
    ])
    error_message = "Desktop denial must apply on the site before forwarding, for every method, within Bunny's five-condition/five-pattern limits."
  }

  assert {
    condition = alltrue([for scheme, rule in bunnynet_pullzone_edgerule.desktop_protocols :
      toset(flatten(rule.triggers[*].patterns)) == toset(flatten([for host in ["site.invalid", "test-dev-site.b-cdn.net"] : [for path in [
        "/api/mcp", "/api/mcp/status", "/api/events", "/api/editor/cli-import",
        "/api/oauth/authorize", "/api/oauth/token", "/api/oauth/register", "/api/oauth/revoke", "/api/oauth/consent", "/api/oauth/confirm",
        "/.well-known/oauth-authorization-server/api/oauth", "/.well-known/oauth-protected-resource/api/mcp",
      ] : "${scheme}://${host}${path}"]]))
    ]) && toset(keys(bunnynet_pullzone_edgerule.desktop_protocols)) == toset(["http", "https"])
    error_message = "Only the twelve exact desktop paths may be denied, on both site hostnames and both schemes, without wildcard path expansion."
  }

  # Bunny compares the query-free absolute URL. A desktop address inside a normal query is not that path.
  assert {
    condition = alltrue(flatten([for scheme, rule in bunnynet_pullzone_edgerule.desktop_protocols : [for host in ["site.invalid", "test-dev-site.b-cdn.net"] : [for path in [
      "/api/mcp?session=one", "/api/mcp/status?probe=true", "/api/events?client=one",
      "/api/editor/cli-import?client=one", "/api/oauth/authorize?redirect_uri=https://site.invalid/login",
      "/.well-known/oauth-protected-resource/api/mcp?probe=true",
    ] : contains(flatten(rule.triggers[*].patterns), "${scheme}://${host}${split("?", path)[0]}")]]]))
    error_message = "Query variants of blocked protocol paths must remain blocked."
  }

  assert {
    condition = alltrue(flatten([for scheme, rule in bunnynet_pullzone_edgerule.desktop_protocols : [for host in ["site.invalid", "test-dev-site.b-cdn.net"] : [for path in [
      "/", "/login?return=/api/mcp", "/register?return=https://site.invalid/api/oauth/token",
      "/api/auth/magic-link/verify?token=example&callbackURL=https://site.invalid/api/mcp",
      "/_server/registrationCompleteFn", "/api/my/files?path=game/saves/one.serasave", "/api/my/stat?path=one",
      "/api/my/storage", "/api/catalog/refresh", "/api/media/editor", "/api/artworks/atlas", "/health",
      "/api/mcpx", "/api/mcp/extra", "/api/mcp/status/extra", "/nested/api/mcp",
      "/api/oauth/future", "/api/oauth/token/extra", "/api/foo/https://site.invalid/api/mcp",
      "/.well-known/openid-configuration", "/.well-known/oauth-authorization-server/another",
      "/.well-known/oauth-protected-resource/api/mcp/extra",
    ] : !contains(flatten(rule.triggers[*].patterns), "${scheme}://${host}${split("?", path)[0]}")]]]))
    error_message = "Auth, ordinary API/RPC, health, metadata neighbors and query-carried desktop URLs must not enter the desktop block."
  }

  assert {
    condition = (
      bunnynet_pullzone_edgerule.start_server.enabled &&
      bunnynet_pullzone_edgerule.start_server.actions[0].type == "OriginUrl" &&
      bunnynet_pullzone_edgerule.start_server.actions[0].parameter1 == "https://api.invalid%%{Request.Path}" &&
      contains(flatten(bunnynet_pullzone_edgerule.start_server.triggers[*].patterns), "*/api/*") &&
      contains(flatten(bunnynet_pullzone_edgerule.start_server.triggers[*].patterns), "*/_server/*") &&
      !bunnynet_pullzone.public["site"].block_post_requests && !bunnynet_pullzone.public["site"].strip_cookies &&
      bunnynet_pullzone_edgerule.auth_head.enabled && bunnynet_pullzone_edgerule.file_head.enabled
    )
    error_message = "Ordinary Auth/RPC forwarding, POST, cookies and existing HEAD boundaries must survive desktop denial."
  }
}
