locals {
  mail_domain = local.hosts.site
  # Registration precedes DNS planning because Resend owns record cardinality.
  mail_records = {
    for record in resend_domain.mail.records : "${record.record}:${record.type}:${record.name}" => record
  }
  mail_dns_names = {
    for key, record in local.mail_records : key => contains(["@", local.config.domain], trimsuffix(record.name, ".")) ? "" : trimsuffix(trimsuffix(record.name, "."), ".${local.config.domain}")
  }
}

resource "resend_domain" "mail" {
  name           = local.mail_domain
  region         = local.config.mail.region
  sending        = "enabled"
  receiving      = "enabled"
  open_tracking  = false
  click_tracking = false
}

resource "bunnynet_dns_record" "mail" {
  # Replace the site's CNAME before adding MX at the same hostname.
  depends_on = [bunnynet_dns_record.public]
  for_each   = local.mail_records

  zone        = data.bunnynet_dns_zone.app.id
  name        = local.mail_dns_names[each.key]
  type        = each.value.type
  value       = each.value.value
  priority    = try(tonumber(each.value.priority), 0)
  ttl         = 300
  accelerated = false

  lifecycle {
    precondition {
      condition     = local.dns.site.name == "" || local.mail_dns_names[each.key] == local.dns.site.name || endswith(local.mail_dns_names[each.key], ".${local.dns.site.name}")
      error_message = "Resend returned a DNS name outside the environment's mail domain. Inspect the Resend domain and returned records before publishing DNS."
    }
  }
}

resource "bunnynet_dns_record" "mail_dmarc" {
  depends_on = [resend_domain_verification.mail]

  zone        = data.bunnynet_dns_zone.app.id
  name        = local.dns.site.name == "" ? "_dmarc" : "_dmarc.${local.dns.site.name}"
  type        = "TXT"
  value       = "v=DMARC1; p=reject;"
  ttl         = 300
  accelerated = false
}

resource "resend_domain_verification" "mail" {
  depends_on = [bunnynet_dns_record.mail]

  domain_id = resend_domain.mail.id
  timeout   = "10m"
  dns_hash = sha256(jsonencode({
    for key, record in bunnynet_dns_record.mail : key => {
      name     = record.name
      type     = record.type
      value    = record.value
      priority = record.priority
    }
  }))
}

resource "resend_api_key" "auth" {
  name       = "${local.name}-auth"
  permission = "sending_access"
  domain_id  = resend_domain.mail.id
}

output "mail" {
  description = "Public mail identity; all addresses at the receiving domain share one Resend collection."
  value = {
    domain    = local.mail_domain
    sender    = "${local.config.mail.sender}@${local.mail_domain}"
    domain_id = resend_domain.mail.id
    status    = resend_domain_verification.mail.status
  }
}
