# Bunny infrastructure

Terraform prepares Bunny static hosting, S3 storage and separate Neon PostgreSQL
projects for `dev` and `prod` in Frankfurt. The public site, My, Game, Studio and API
live under `web/`; their build/release contract is
[`../web/README.md`](../web/README.md).

Neon Functions, managed Better Auth and custom domains are owned by the pinned
fork of the official [Neon provider](https://github.com/neondatabase/terraform-provider-neon).
Function deployment and API DNS remain Terraform-owned; the domain resource's
computed CNAME feeds Bunny directly. No Neon CLI/local-exec infrastructure
fallback is used.

[`../mise.toml`](../mise.toml) pins Terraform, Bunny CLI, SOPS, age, and jq.
[`../Argcfile.sh`](../Argcfile.sh) owns all repository commands.

## Ownership and public configuration

- [`backend.json`](backend.json) names the private state bucket and region.
- [`app.json`](app.json) names environments, storage prefixes, the existing DNS
  zone, desired hostnames, and explicitly published domain bindings.
- `bootstrap/` imports the private S3 state zone in workspace `default`.
- `app/` owns storage/CDN, Neon projects/Auth/Functions and their DNS in `dev`/`prod`.
- [`provider.json`](provider.json) pins the fork source, commit, version
  and six platform binary SHA256 digests.
- Neon projects use `org-ancient-grass-37795644`, `aws-eu-central-1`, PostgreSQL 17,
  database/role `app`, and 0.25–1 CU autoscaling.
- The existing `serakki.dev` DNS zone is data-only, pinned to ID `925582`.
  Mail, verification records, and zone settings stay outside Terraform state.
  Application workspaces own their published website/API records; production
  owns the apex through an automatically flattened CNAME and has no `www` alias.

DNS already uses Bunny's `kiki.bunny.net` and `coco.bunny.net` nameservers.
No registrar change or empty replacement DNS zone is needed.

| Zone key | Purpose | Development domain | Production domain |
| --- | --- | --- | --- |
| `site` | Public website | `dev.serakki.dev` | `serakki.dev` |
| `my` | Launcher and selectors | `my.dev.serakki.dev` | `my.serakki.dev` |
| `studio` | Browser Editor | `studio.dev.serakki.dev` | `studio.serakki.dev` |
| `game` | Browser Game | `game.dev.serakki.dev` | `game.serakki.dev` |
| `private` | API-owned resource objects | No public CDN | No public CDN |

Every storage zone is Standard tier, Frankfurt (`DE`), with S3 enabled at creation
and no replication regions. Four public
zones per environment have linked pull zones using European CDN delivery. The
private zone and state bucket have no pull zone. Storage credentials and private
objects must never be embedded in a frontend build.

Both environments publish `site`, `my`, `studio` and `game`. Each web serves its
own static assets through its linked Bunny CDN; there is no separate asset zone
or `cdn.*` domain. Each opted-in key creates a DNS record and TLS hostname.
Bunny automatically flattens the production apex CNAME into A/AAAA answers.
Generated `b-cdn.net` endpoints can serve public files before custom domains bind. Import/reconcile
existing website records before opting a previously hosted name into Terraform.

The `api` names (`api.dev.serakki.dev`, `api.serakki.dev`) point directly to Neon.
Their CNAME records are always managed with the Function/domain resources; the
`published` switch controls only static CDN hostnames. My/Game query entry and
Studio hash routing work at `/` without a CDN SPA fallback. Website directory indexing
and cache behavior must be checked against the prerendered `/license/`, `/privacy/`,
`/board-demo/` and `/editor-demo/` documents during cutover.
Empty storage/CDN provisioning does not prove a working application or deep links.

Neon injects DATABASE_URL for its branch. Terraform supplies the three explicit
frontend origins and private S3 endpoint/bucket/credentials only to the Function;
none enter frontend builds. Game CDN permits cross-origin AVIF/Ogg/PNG reads for
Studio and My. Managed Auth remains provisioned but the current shared sandbox
does not use it or isolate users.

## Credentials

[`secrets.example.json`](secrets.example.json) documents the encrypted bootstrap
payload. `argc infra-secrets-init` builds it automatically:

| Value | Source |
| --- | --- |
| `BUNNYNET_API_KEY` | Your Bunny account API key, entered at a hidden local prompt |
| `NEON_API_KEY` | API key for the confirmed Neon organization, entered at a hidden local prompt |
| `AWS_ACCESS_KEY_ID` | State zone's S3 access key/bucket name, fetched from Bunny |
| `AWS_SECRET_ACCESS_KEY` | State zone's S3 password, fetched from Bunny |
| `AWS_REGION` | State zone's S3 region, fetched and checked against public configuration |
| `TF_VAR_state_zone_id` | Existing state zone ID, used by the declarative import |

The command uses the supplied account key for its Bunny credential lookup. It does
not read or copy `zbav-se.me` credentials, recipients, encrypted files, or CLI profile
secrets. The profile selected by `BUNNYNET_PROFILE` (default `default`) is used only
by the state-zone creation/lookup commands; ordinary Terraform operations use SOPS.

SOPS encrypts `infra/secrets.enc.json` for the public recipient in `.sops.yaml`.
The default private identity is
`${XDG_CONFIG_HOME:-$HOME/.config}/sops/age/serakki.agekey`. It is created only on
first initialization and stays outside the repository. An explicit
`SOPS_AGE_KEY_FILE` must point to an existing identity outside the repository.
Back up that private identity privately; future checkouts must restore it rather
than generate a replacement. Commit the ciphertext and public recipient file.

Credentials flow through pipes and process environments, not command arguments,
plaintext JSON/tfvars, dotenv files, or console output. An existing encrypted file
is never overwritten by initialization. Use `argc infra-secrets-edit` for rotation;
SOPS uses `SOPS_EDITOR` or `EDITOR` and manages its temporary decrypted editor file.
Application-zone passwords are generated by Bunny and retained in Terraform state;
they do not need manually copied SOPS entries.

Managed Better Auth does not require a self-hosted `BETTER_AUTH_SECRET`.
Neon-managed auth/runtime endpoints come from provider outputs.
The live Neon API currently requires its default stored-password mode; the
optional `store_password = "no"` is rejected, so database credentials remain
sensitive values in private Terraform state. No database password, OAuth client secret or S3 password belongs in
a frontend build. The API uses Neon-injected `DATABASE_URL` and Terraform-provided
private S3 credentials; browser builds receive only public origins.

## Pinned local Neon provider

The current fork is `marek-hanzal/neon` `0.17.0-serakki.2` at commit
`34c1d966651cd33c547c00cd193801f976bd3a50`, in sibling `../terraform-provider-neon`.
The pinned commit is pushed to our GitHub fork. There is no registry release;
installation builds the exact source and verifies all six binary digests.
Do not change a binary under an already pinned version.

`argc infra-provider-install` clones the fork into the configured sibling path
when absent, checks out the exact commit, and uses its own mise toolchain to build
all six platforms. An existing checkout must already be clean at the pinned
commit; installation never resets local changes. Every app operation checks
all binary digests, writes `.out/terraform/provider.tfrc`, and uses that local
filesystem mirror only for the fork. Other providers still use the registry.
Inherited Terraform CLI configuration is cleared; global overrides are not used.
The checkout's ignored build outputs are not part of its clean-source check.

The API bundle is packaged by `argc web-build dev|prod` into
`.out/web/<environment>/api.zip`, using fixed ZIP metadata. Plan/apply gets its
absolute path via `TF_VAR_api_archive`. Rebuilding identical bytes preserves the
hash; code/env changes deploy the same Function in place. Deploy waits for an
active successful deployment before proceeding. Auth enablement is on database
`app`; no Auth users or OAuth/email settings are created. API outputs contain
public endpoints and identities; environment values remain sensitive in state.

## Bootstrap and environment preparation

Run from the repository root, one command at a time. The Bunny CLI profile must
already be logged in to the account containing DNS zone `925582` before creation.
No cloud resources are created by installing tools or running `infra-check`.

```bash
mise install
argc infra-provider-install
argc infra-check

# Creates only the private S3 state zone; safe to repeat if it already exists.
argc infra-bootstrap-create

# Enter Bunny and Neon organization API keys at hidden local prompts.
argc infra-secrets-init
argc infra-bootstrap-init
argc infra-bootstrap-plan
argc infra-bootstrap-apply

argc web-build dev
argc infra-init dev
argc infra-plan dev
argc infra-apply dev

argc web-build prod
argc infra-init prod
argc infra-plan prod
argc infra-apply prod
```

The initial `create` is the one bootstrap exception to Terraform resource
creation: the S3 backend must exist before Terraform can initialize. The first
bootstrap apply imports that zone and reads existing DNS; it does not recreate
either. Missing storage with existing bootstrap metadata or secrets is treated as
recovery, not as permission to recreate an empty backend.

`apply` displays its plan and requires Terraform's interactive confirmation.
There is no `prevent_destroy` policy; deliberate changes, including deletions,
are reviewed in the plan and admitted by that confirmation.
The commands expose no destroy or auto-approve operation. All environment commands
require exactly `dev` or `prod`; plan/apply never create missing workspaces. Each
operation selects and pins its explicit workspace, ignoring inherited selection.
Backend guards check the bucket, key, region, S3 endpoint, and application workspace
prefix before plan/apply. AWS credential/configuration inheritance, Terraform debug
logging, and injected Terraform CLI arguments are cleared before secret loading.

`argc infra-plan <environment>` also saves a private binary plan and dependency
graph in `.out/terraform/plan-<environment>.tfplan` and `.tfplan.dot`. The binary
can contain credentials; it stays ignored and is only inspection evidence.
`infra-apply` generates its own fresh interactive plan. To recover an interrupted
operation, first verify that it has stopped, then use `argc infra-unlock
<environment> <lock UUID>` with the exact diagnostic UUID and Terraform's prompt.

State paths in the private `serakki-terraform` bucket are:

```text
bootstrap/terraform.tfstate
workspaces/dev/app/terraform.tfstate
workspaces/prod/app/terraform.tfstate
```

All states share the backend credentials; workspaces separate resource ownership,
not account permissions. Run only one Terraform operation at a time, including
across checkouts/machines. `use_lockfile = true` detects an existing lock, but
Bunny's conditional-write behavior is not a reliable distributed mutex (the
reference project's live concurrency probe found non-atomic writes).

State contains passwords even when Terraform marks values sensitive. SOPS protects
the credential file, not remote state. Bunny S3 currently has no object versioning
or S3 SSE/SSE-C; keep protected recovery snapshots outside Git. Backend metadata,
state, plans, private keys, and encrypted temporary files are ignored.

## Local publication and recovery

`argc deploy dev|prod` builds all five targets, displays a fresh interactive
Terraform plan, applies it, uploads non-HTML files before HTML, then purges the
four static pull zones. Old static files remain available to already-open tabs.
The Function bundle's publication remains pending until all media upload batches
settle, its immutable readiness receipt is uploaded, and the API atomically
activates that candidate in PostgreSQL. Failed uploads never advance the active
catalog or HTML. Seed projects are inserted once and are not overwritten by deploy.
The release is coordinated rather than atomic across four hosts; inspect a failed
HTML publication or purge before retrying.

For a new environment, first keep its `published` list empty, deploy, and inspect
its generated `b-cdn.net` endpoints. Then enable the four web keys and apply.
Bunny's first certificate request can precede DNS propagation and report that the
domain is not pointing to its servers. Check public DNS and repeat plan/apply
after it resolves; certificate/hostname changes stay Terraform-owned.

After each publication run `argc web-smoke <environment>` and `argc api-smoke
<environment>`. Check `/license/`, `/privacy/`, `/board-demo/` and `/editor-demo/`,
asset MIME/content, unknown-path 404, and HTTP-to-HTTPS redirect as appropriate.
Frontends allow direct requests without a Referer; browser caching is 60 seconds
and CDN caching 300 seconds.

`argc infra-dns-info` reads the live zone's public records for pre-change snapshots
and exact post-change comparison. The 2026-10-15 cutover snapshot and plan/apply
evidence are under local `.out/infra/cutover/`. That cutover imports the eight
previous website A/AAAA records and the old `www` CNAME, retires them through
Terraform, and gives the apex a fresh CNAME with automatic flattening. Mail and verification
records keep their existing identities and values. Future recovery changes must
likewise be expressed in a reviewed Terraform plan; do not recreate the zone or
blindly restore its complete old snapshot over newer records.

## Verification

`argc infra-format` formats HCL. `argc infra-lock` refreshes the pinned provider
checksums in isolated roots without accessing remote state; commit both lockfiles.
The fork includes all six macOS/Linux/Windows x64/arm64 packages.
`argc infra-check` validates isolated copies with backend initialization disabled,
then runs mocked plan regressions for both environments. It needs no cloud secrets
and never initializes or changes the real backend. The command regressions run via
`argc test test/scripts/infra.test.ts`.

This verification proves configuration and command boundaries, not live provider
acceptance, TLS issuance, deployment, or application behavior. Those require the
explicit bootstrap/environment plan/apply sequence and real provider deployment and HTTPS smoke checks.

## References

- [Bunny S3 capabilities](https://bunny.net/docs/storage/s3)
- [Pinned Bunny provider](https://registry.terraform.io/providers/BunnyWay/bunnynet/0.19.1/docs)
- [Terraform S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3)
- [SOPS process environment integration](https://getsops.io/docs/usage/advanced/#passing-secrets-to-other-processes)
