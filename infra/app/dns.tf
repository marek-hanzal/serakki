data "bunnynet_dns_zone" "app" {
  domain = local.config.domain

  lifecycle {
    postcondition {
      condition     = self.id == local.config.dns_zone_id
      error_message = "The Bunny account does not contain the expected Serakki DNS zone."
    }
  }
}

resource "bunnynet_dns_record" "public" {
  for_each = local.site_keys

  zone = data.bunnynet_dns_zone.app.id
  name = local.config.site_label
  # Native CDN aliases return addresses, allowing MX on the site's hostname.
  type        = "PullZone"
  value       = bunnynet_pullzone.public[each.key].name
  pullzone_id = bunnynet_pullzone.public[each.key].id
  ttl         = 300
  accelerated = false
}

resource "bunnynet_pullzone_hostname" "public" {
  for_each = local.site_keys

  depends_on = [bunnynet_dns_record.public]

  pullzone    = bunnynet_pullzone.public[each.key].id
  name        = local.site_host
  tls_enabled = true
  force_ssl   = true
}
