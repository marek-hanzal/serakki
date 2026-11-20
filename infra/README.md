# Infrastructure operations

Terraform publishes the public Serakki website and manages its site domain and
inbound support mail. Native application builds have their own
[module tasks](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure);
[Steam release orchestration](../wiki/_internal/engineering/development.md#release-preparation)
is not restored.

## Ownership

- [`backend.json`](backend.json) and [`bootstrap/`](bootstrap/main.tf) admit the
  existing private S3 state bucket and Bunny DNS zone. Website deployment uses the
  unchanged backend identity declared directly in [`app/main.tf`](app/main.tf).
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
- [`provider/`](provider) pins the custom provider versions and binary checksums.
  Mise downloads and verifies those exact releases; native `install` places them
  in Terraform's local mirror under `.out/providers/`. [`terraform.tfrc`](terraform.tfrc)
  selects that mirror for the custom providers and the registry for Bunny.
- [`secrets.example.json`](secrets.example.json) documents the credentials. Mise
  decrypts the selected workspace's SOPS JSON directly, without a plaintext file.

## Commands

Prepare Web using its [local setup](../@web/README.md), then install the tools with
`mise -C infra install`. The environment files select existing age identities:

| Environment | Age identity | Website |
| --- | --- | --- |
| `dev` | `~/.config/sops/age/serakki.dev.agekey` | `https://dev.serakki.dev` |
| `prod` | `~/.config/sops/age/serakki.prod.agekey` | `https://serakki.dev` |

Keep private identities outside the checkout. `MISE_SOPS_AGE_KEY_FILE` can select
another identity location. No repository-wide dotenv file is loaded.

From the repository root:

```bash
mise run web:deploy-dev
mise run web:deploy-prod
```

Each deploy builds the current Web with the origin derived from `workspace.json`,
initializes Terraform, saves a plan and applies that exact plan. This publishes
only the website; it does not release desktop applications, change versions or
create Git tags. The existing bootstrap bucket is a prerequisite, not recreated
by deployment.

To review before publishing, use `web:plan-dev` or `web:plan-prod`, then
`mise -C infra -E dev run apply` or `mise -C infra -E prod run apply`.
Plans live at `infra/.out/dev.tfplan` and `infra/.out/prod.tfplan`; Terraform's
local metadata is also separate per environment. Inside `infra/`, the same tasks
are `mise -E dev run plan`, `mise -E dev run apply` and `mise -E dev run deploy`
(or `-E prod`). `init` prepares the existing backend and providers without a build.

Terraform still consumes the prepared output, never runs the compiler itself,
and verifies the planned file hashes during apply. Keep the shared Web output
unchanged between a separate plan and apply. Deployment holds the Web output lock
and the existing CLI build lock; a normal Web build also takes the output lock.

`mise -C @web run preview` serves prepared output without provider access.
Rebuild without the deployment origin to restore local preview URLs. For native
Terraform inspection use `mise -C infra -E dev exec -- terraform -chdir=app ...`
from the repository root; Terraform tasks run directly in `app/`.

The hosted product stack was retired in #1029. Its source and infrastructure
definitions are preserved at
[`ancient/serakki-before-cloud-retirement`](https://github.com/marek-hanzal/serakki/tree/ancient/serakki-before-cloud-retirement).
