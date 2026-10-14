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
