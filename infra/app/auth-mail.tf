# Handler deployment precedes switching off managed SMTP for magic-link events.
resource "neon_branch_auth_webhook" "mail" {
  depends_on    = [neon_function.api, bunnynet_pullzone_edgerule.start_server, bunnynet_pullzone_hostname.public, bunnynet_dns_record.public, bunnynet_dns_record.api]
  project_id    = neon_branch_auth.app.project_id
  branch_id     = neon_branch_auth.app.branch_id
  database_name = neon_branch_auth.app.database_name
  enabled       = true
  # Neon rejects its own infrastructure as a webhook destination; the public CDN forwards this protocol.
  webhook_url     = "https://${local.hosts.site}/api/auth/email"
  enabled_events  = ["send.magic_link"]
  timeout_seconds = 5
}
