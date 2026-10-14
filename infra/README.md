# Bunny infrastructure

Terraform prepares Bunny static hosting, S3 storage and separate Neon PostgreSQL
projects for `dev` and `prod` in Frankfurt. The real public site and hello targets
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
- [`provider.json`](provider.json) pins the unpublished fork source, commit, version
  and six platform binary SHA256 digests.
- Neon projects use `org-ancient-grass-37795644`, `aws-eu-central-1`, PostgreSQL 17,
  database/role `app`, and 0.25–1 CU autoscaling.
- The existing `serakki.dev` DNS zone is data-only, pinned to ID `925582`.
  Existing website, mail, verification records, and zone settings stay outside
  this Terraform state. Application workspaces own only their opted-in records.

DNS already uses Bunny's `kiki.bunny.net` and `coco.bunny.net` nameservers.
No registrar change or empty replacement DNS zone is needed.

| Zone key | Purpose | Development domain | Production domain |
| --- | --- | --- | --- |
| `site` | Public website | `dev.serakki.dev` | `serakki.dev` |
| `my` | Launcher and selectors | `my.dev.serakki.dev` | `my.serakki.dev` |
| `studio` | Browser Editor | `studio.dev.serakki.dev` | `studio.serakki.dev` |
| `game` | Browser Game | `game.dev.serakki.dev` | `game.serakki.dev` |
| `assets` | Public published media | `cdn.dev.serakki.dev` | `cdn.serakki.dev` |
| `private` | Private project files/uploads | No public CDN | No public CDN |

Every storage zone is Standard tier, Frankfurt (`DE`), with S3 enabled at creation
and no replication regions. Storage resources use `prevent_destroy`. Five public
zones per environment have linked pull zones using European CDN delivery. The
private zone and state bucket have no pull zone. Storage credentials and private
objects must never be embedded in a frontend build.

`published.dev` enables all five public CDN hostnames after uploading and checking
their initial build. Production remains unbound (`published.prod = []`), so its
storage/CDN preparation does not change the existing website DNS or certificates.
Generated `b-cdn.net` endpoints can serve public files before custom domains bind.

Each opted-in key creates its CNAME and TLS hostname.
Before opting in a hostname that already has records, explicitly reconcile/import
those records in the same cutover change; this slice does not implement an existing
website takeover. In particular, do not enable production `site` while its current
GitHub Pages records remain unmanaged.

The `api` names (`api.dev.serakki.dev`, `api.serakki.dev`) point directly to Neon.
Their CNAME records are always managed with the Function/domain resources; the
`published` switch controls only static CDN hostnames. The hello pages need only `/`; do not
add SPA fallback until real application routing exists. Website directory indexing
and cache behavior must be checked against the prerendered `/license/`, `/privacy/`,
`/board-demo/` and `/editor-demo/` documents during cutover.
Empty storage/CDN provisioning does not prove a working application or deep links.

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
a frontend build. The hello API currently needs no runtime secrets.

## Pinned local Neon provider

The current fork is `marek-hanzal/neon` `0.17.0-serakki.2` at commit
`34c1d966651cd33c547c00cd193801f976bd3a50`, in sibling `../terraform-provider-neon`.
Its implementation is currently local and has not been pushed or released. A new
machine or hosted CI cannot fetch that unpublished commit until it is pushed;
provider preparation fails explicitly rather than silently skipping validation.
Do not change a binary under an already pinned version.

`argc infra-provider-install` requires a clean checkout at the pinned commit and
uses its own mise toolchain to build all six platforms. Every app operation checks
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
The commands expose no destroy or auto-approve operation. All environment commands
require exactly `dev` or `prod`; plan/apply never create missing workspaces. Each
operation selects and pins its explicit workspace, ignoring inherited selection.
Backend guards check the bucket, key, region, S3 endpoint, and application workspace
prefix before plan/apply. AWS credential/configuration inheritance, Terraform debug
logging, and injected Terraform CLI arguments are cleared before secret loading.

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

## First publication and existing-site cutover

1. Keep `published` empty for initial provisioning. Run `argc deploy dev`; this
   applies the API and zones, then uploads all four static targets. Inspect the
   generated Bunny `b-cdn.net` outputs before enabling static custom domains.
2. Add public keys to `published.dev`, plan/apply, then run `argc web-smoke dev`.
   Verify legal/demo directory URLs as well as root pages and API health.
   DNS creation can precede public propagation: Bunny's initial certificate
   request may report that the domain is not pointing to its servers. Check the
   public CNAME and repeat plan/apply after it resolves; no out-of-band hostname
   or certificate mutation is needed.
3. Confirm native Function health and the managed Auth JWKS endpoint, then repeat
   the plan to check drift. Public frontends allow direct requests without a
   Referer; browser caching is 60 seconds and CDN caching 300 seconds. The dedicated
   asset zone uses a one-year TTL and must only receive immutable public assets.
4. Repeat publication for production before changing its live DNS. The production
   apex currently has four GitHub Pages A and four AAAA records; `www` is a GitHub
   Pages CNAME. Re-read current records, import/reconcile only these website
   records in a reviewed Terraform cutover, and bind `www` to the same Bunny site.
   Preserve MX, SPF, DKIM, DMARC, mail hosts and verification records. Do not simply
   add an apex CNAME beside existing A/AAAA records.
5. Update website hosting/privacy documentation and retire the Pages publication
   job in the same cutover. Verify production HTTPS and document rollback to the
   saved prior website records. The production website and mail DNS have not been migrated yet.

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
