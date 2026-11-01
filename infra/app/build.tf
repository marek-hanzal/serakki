variable "build_environment" {
  description = "Explicit local toolchain environment for the credential-free compiler."
  type        = map(string)
  nullable    = false
  validation {
    condition     = alltrue([for name in keys(var.build_environment) : contains(["PATH", "HOME", "TMPDIR", "SystemRoot"], name)]) && contains(keys(var.build_environment), "PATH")
    error_message = "Build receives only PATH, HOME, TMPDIR and optional SystemRoot; PATH is required."
  }
}

variable "prepared" {
  description = "Explicit compiled game directories prepared by this invocation, keyed by absolute authored project path."
  type        = map(string)
  default     = {}
  nullable    = false
}

locals {
  build_script     = abspath("${path.module}/../build.mjs")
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
    mode        = "game"
    prepared    = var.prepared
    origins     = { for target in ["site", "cdn", "public", "premium", "community"] : target => "https://${local.hosts[target]}" }
    sources = [
      { input = abspath("${path.module}/../../game/serakki"), channel = "premium" },
      { input = abspath("${path.module}/../../game/serakki-mini"), channel = "public" },
    ]
  })
}

locals {
  build = jsondecode(data.script_output.build.stdout)
  # Placement belongs to infrastructure. Compiler inventories retain their
  # original paths; no intermediate site/CDN copy is needed.
  # Wiki media stays beside its documents on the same origin.
  site_files = toset([for key in keys(local.build.files.application) : key if startswith(key, "wiki/") || anytrue([for extension in [".html", ".md", ".txt", ".xml"] : endswith(key, extension)])])
  publication = {
    environment = local.build.environment
    projects    = local.build.projects
    files = {
      site      = { for key, file in local.build.files.application : key => file if contains(local.site_files, key) }
      cdn       = { for key, file in local.build.files.application : key => file if !contains(local.site_files, key) }
      public    = merge(local.build.files.public, local.build.files.website)
      premium   = local.build.files.premium
      community = local.build.files.community
    }
  }
}

data "archive_file" "api" {
  type             = "zip"
  source_file      = local.build.programs.api.source
  output_path      = abspath("${path.module}/../../.out/web/${terraform.workspace}/api.zip")
  output_file_mode = "0644"
  lifecycle {
    postcondition {
      condition     = self.output_size <= 32 * 1024 * 1024
      error_message = "Neon Function exceeds the 32 MiB compressed limit."
    }
  }
}
