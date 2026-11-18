variable "build_environment" {
  description = "Explicit local toolchain environment for the credential-free compiler."
  type        = map(string)
  nullable    = false
  validation {
    condition     = alltrue([for name in keys(var.build_environment) : contains(["PATH", "HOME", "TMPDIR", "SystemRoot"], name)]) && contains(keys(var.build_environment), "PATH")
    error_message = "Build receives only PATH, HOME, TMPDIR and optional SystemRoot; PATH is required."
  }
}

locals {
  build_script     = abspath("${path.module}/../../@web/deploy.mjs")
  source_directory = abspath("${path.module}/../..")
}

# Known configuration is deliberate: compiling after resource changes would hide
# artifact hashes during plan and prevent a truthful unchanged deployment.
data "script_output" "build" {
  script            = local.build_script
  sha256            = filesha256(local.build_script)
  working_directory = local.source_directory
  environment       = var.build_environment
  timeout_seconds   = 3600
  stdin = jsonencode({
    environment = terraform.workspace
    origin      = "https://${local.site_host}"
  })
}

locals {
  build = jsondecode(data.script_output.build.stdout)
}
