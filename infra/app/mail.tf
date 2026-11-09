locals {
  mail_domain = local.site_host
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
  sending        = "disabled"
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
      condition     = local.config.site_label == "" || local.mail_dns_names[each.key] == local.config.site_label || endswith(local.mail_dns_names[each.key], ".${local.config.site_label}")
      error_message = "Resend returned a DNS name outside the environment's mail domain. Inspect the Resend domain and returned records before publishing DNS."
    }
  }
}

resource "bunnynet_dns_record" "mail_dmarc" {
  depends_on = [resend_domain_verification.mail]

  zone        = data.bunnynet_dns_zone.app.id
  name        = local.config.site_label == "" ? "_dmarc" : "_dmarc.${local.config.site_label}"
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

output "mail" {
  description = "Public mail identity; all addresses at the receiving domain share one Resend collection."
  value = {
    domain    = local.mail_domain
    domain_id = resend_domain.mail.id
    status    = resend_domain_verification.mail.status
  }
}
