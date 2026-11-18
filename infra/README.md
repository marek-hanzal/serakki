# Infrastructure operations

Terraform publishes the public Serakki website and manages its site domain and
inbound support mail. Steam delivery and native application builds have separate
[release commands](../wiki/_internal/engineering/development.md#release).

## Ownership

- [`backend.json`](backend.json) and [`bootstrap/`](bootstrap/main.tf) admit the
  shared private S3 state bucket and existing Bunny DNS zone.
- [`workspace.json`](workspace.json) identifies the site domain, DNS zone, storage
  region and inbound mail region for each environment.
- [`app/`](app/main.tf) owns one Bunny Storage and Pull Zone, its DNS/TLS records,
  static publication through S3 Sync and Resend inbound support mail. The site
  hosts its documents, Worker scripts and example packs on the same origin.
- The Script provider runs [Web compiler](../@web/deploy.mjs) during plan with only the
  selected toolchain environment and public site origin. The compiler prepares
  the authored examples and admits exact generated files and hashes. S3 Sync
  publishes assets before HTML. Successful reconciliation triggers the Bunny
  purge. Keep the source and output files stable through saved-plan apply.
- [`provider/`](provider) pins the custom provider binaries and their checksums.
  [`secrets.example.json`](secrets.example.json) documents the required credentials.
  SOPS stores each workspace's keys independently and reads its age identity from
  outside the checkout.

## Commands

Run commands from the repository root through [`Argcfile.sh`](../Argcfile.sh).
[`mise.toml`](../mise.toml) pins the toolchain.

- `mise -C @web run build` prepares the site locally. `mise -C @web run preview` serves that
  prepared static site without provider access.
- `argc infra-init <workspace>` prepares credentials, the backend and the named
  workspace. `argc deploy <workspace>` additionally prepares the site DNS and
  Resend domain before applying the complete website publication plan. Resend
  returns the exact DNS records after its domain exists. If Bunny cannot yet
  issue the certificate, retry publication after the new DNS records propagate.
- `argc infra-plan <workspace>` saves a plan under `.out/terraform/`.
  `argc infra-apply <workspace> -- <saved-plan>` applies that plan to the same
  workspace. Verify its scope and artifact inputs before applying.
- `argc infra-provider-install` verifies and installs custom providers for the
  current host. `argc infra-lock` updates the provider lock files.

The hosted product stack was retired in #1029. Its source and infrastructure
definitions are preserved at
[`ancient/serakki-before-cloud-retirement`](https://github.com/marek-hanzal/serakki/tree/ancient/serakki-before-cloud-retirement).
