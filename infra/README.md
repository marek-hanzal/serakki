# Infrastructure operations

Terraform publishes the public Serakki website and manages its site domain and
inbound support mail. Native application builds have their own
[module tasks](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure);
[Steam release orchestration](../wiki/_internal/engineering/development.md#release-preparation)
is not restored.

## Ownership

- [`backend.json`](backend.json) and [`bootstrap/`](bootstrap/main.tf) admit the
  shared private S3 state bucket and existing Bunny DNS zone.
- [`workspace.json`](workspace.json) identifies the site domain, DNS zone, storage
  region and inbound mail region for each environment.
- [`app/`](app/main.tf) owns one Bunny Storage and Pull Zone, its DNS/TLS records,
  static publication through S3 Sync and Resend inbound support mail. The site
  hosts its documents, Worker scripts and example packs on the same origin.
- Web's [mise build](../@web/mise.toml) prepares the site before Terraform runs.
  [`files.tf`](app/files.tf) reads `@web/.out/build/client/` with native `fileset`
  and `filesha256` and assigns content types. S3 Sync verifies the planned hashes
  before writing and publishes assets before HTML. Successful reconciliation
  triggers the Bunny purge. Keep the output unchanged through saved-plan apply.
- [`provider/`](provider) pins the custom provider binaries and their checksums.
  [`secrets.example.json`](secrets.example.json) documents the required credentials.
  SOPS stores each workspace's keys independently and reads its age identity from
  outside the checkout.

## Commands

[`mise.toml`](mise.toml) pins Terraform, SOPS and age. Install them with
`mise -C infra install` from the repository root. Infrastructure commands use
`mise -C infra exec -- <command>` there, or `mise exec -- <command>` inside
`infra/`. Credentials come from the invoking environment; no repository-wide
dotenv file is loaded.

[`@web/mise.toml`](../@web/mise.toml) owns compilation. With the backend, provider
mirror and workspace credentials configured, run from the repository root:

```bash
SERAKKI_APP_ORIGIN=https://dev.serakki.dev mise -C @web run build
TF_WORKSPACE=dev mise -C infra exec -- terraform -chdir=app plan -out=../../@web/.out/deploy.tfplan
TF_WORKSPACE=dev mise -C infra exec -- terraform -chdir=app apply ../../@web/.out/deploy.tfplan
```

The selected workspace and build origin must match [`workspace.json`](workspace.json).
Production uses workspace `prod` and origin `https://serakki.dev`. Plan consumes
the prepared output; it never compiles it. Rebuilding between plan and apply
invalidates the planned file hashes. Rebuild without `SERAKKI_APP_ORIGIN` to return
to local preview URLs.

`mise -C @web run preview` serves prepared output without provider access.
Bootstrap, encrypted credential loading and provider installation orchestration
have not been restored after the Argc retirement. Provider releases and checksums
remain pinned in `provider/`; use their documented filesystem-mirror installation.

The hosted product stack was retired in #1029. Its source and infrastructure
definitions are preserved at
[`ancient/serakki-before-cloud-retirement`](https://github.com/marek-hanzal/serakki/tree/ancient/serakki-before-cloud-retirement).
