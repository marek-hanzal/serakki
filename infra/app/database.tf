resource "neon_project" "app" {
  name                      = local.name
  org_id                    = local.config.neon.org
  region_id                 = local.config.neon.region
  pg_version                = 17
  history_retention_seconds = 21600

  branch {
    name          = terraform.workspace
    database_name = "app"
    role_name     = "app"
  }

  primary_compute {
    autoscaling_limit_min_cu = 0.25
    autoscaling_limit_max_cu = 1
  }

  lifecycle {
    prevent_destroy = true
  }
}

output "api" {
  description = "Non-secret Neon deployment identity. Functions/Auth and API DNS await the extended Neon provider."
  value = {
    project_id   = neon_project.app.id
    project_name = neon_project.app.name
    org_id       = neon_project.app.org_id
    branch_id    = neon_project.app.default_branch_id
    domain       = try(local.hosts.api, null)
  }
}
