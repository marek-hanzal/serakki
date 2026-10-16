# Better Auth and Kysely own SQL. Terraform only gates the Function on a
# successful JS invocation; destroying this resource never changes database data.
resource "script_run" "migration" {
  script          = local.build.programs.migration.source
  sha256          = local.build.programs.migration.sha256
  timeout_seconds = 300
  environment = {
    DATABASE_URL = neon_project.app.connection_uri
  }
}
