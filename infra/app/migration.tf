locals {
  migration_program = abspath("${dirname(var.api_archive)}/migration/migrate.mjs")
}

# Kysely owns SQL and migration history. Terraform only gates the Function on a
# successful JS invocation; destroying this resource never changes database data.
resource "script_run" "migration" {
  depends_on = [neon_branch_auth.app]

  script          = local.migration_program
  sha256          = try(filesha256(local.migration_program), "")
  timeout_seconds = 300
  environment = {
    DATABASE_URL = neon_project.app.connection_uri
  }

  lifecycle {
    precondition {
      condition     = fileexists(local.migration_program)
      error_message = "Migration bundle missing. Run argc web-build <workspace> before plan/apply."
    }
  }
}
