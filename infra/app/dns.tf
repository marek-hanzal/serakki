data "bunnynet_dns_zone" "app" {
  domain = local.config.domain

  lifecycle {
    postcondition {
      condition     = self.id == local.config.dns_zone_id
      error_message = "The Bunny account does not contain the expected Serakki DNS zone."
    }
  }
}

# Empty published sets provision storage/CDN without changing the live website.
resource "bunnynet_dns_record" "public" {
  for_each = local.published

  zone = data.bunnynet_dns_zone.app.id
  name = local.dns[each.key]
  # Bunny flattens an apex CNAME into A/AAAA answers while keeping MX/TXT independent.
  type        = "CNAME"
  value       = "${bunnynet_pullzone.public[each.key].name}.${bunnynet_pullzone.public[each.key].cdn_domain}"
  ttl         = 300
  accelerated = false
}

resource "bunnynet_pullzone_hostname" "public" {
  for_each = local.published

  depends_on = [bunnynet_dns_record.public]

  pullzone    = bunnynet_pullzone.public[each.key].id
  name        = local.hosts[each.key]
  tls_enabled = true
  force_ssl   = true
}
