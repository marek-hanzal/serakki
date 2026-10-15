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
  for_each = local.public

  zone = data.bunnynet_dns_zone.app.id
  name = local.dns[each.key].name
  # Native CDN aliases return addresses, allowing MX on the site's hostname.
  type        = local.dns[each.key].type
  value       = local.dns[each.key].type == "PullZone" ? bunnynet_pullzone.public[each.key].name : "${bunnynet_pullzone.public[each.key].name}.${bunnynet_pullzone.public[each.key].cdn_domain}"
  pullzone_id = local.dns[each.key].type == "PullZone" ? bunnynet_pullzone.public[each.key].id : null
  ttl         = 300
  accelerated = false
}

resource "bunnynet_pullzone_hostname" "public" {
  for_each = local.public

  depends_on = [bunnynet_dns_record.public]

  pullzone    = bunnynet_pullzone.public[each.key].id
  name        = local.hosts[each.key]
  tls_enabled = true
  force_ssl   = true
}
