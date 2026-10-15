# Bunny, Neon, Resend and Stripe infrastructure

Terraform prepares Bunny static hosting, S3 storage and separate Neon PostgreSQL
projects for `dev` and `prod` in Frankfurt, with Resend mail in Ireland. The public site, My, Game, Studio and API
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
- [`app.json`](app.json) contains complete `dev` and `prod` blocks. Each owns its
  storage prefix, DNS zone and records, regions, Auth/mail settings, and
  domain bindings; consumers select their environment once. Bootstrap and the
  zone-wide audit require both blocks to identify the same DNS zone.
- `bootstrap/` imports the private S3 state zone in workspace `default`.
- `app/` owns storage/CDN, Neon projects/Auth/Functions, Resend sending/receiving domains and their DNS in `dev`/`prod`.
- [`provider.json`](provider.json) pins the Neon fork source, commit, version
  and six platform binary SHA256 digests; [`script-provider.json`](script-provider.json)
  pins the separate local script provider in the same way. [`resend-provider.json`](resend-provider.json)
  pins the Resend fork and its six binaries.
- Neon projects use `org-ancient-grass-37795644`, `aws-eu-central-1`, PostgreSQL 17,
  database/role `app`, and 0.25–1 CU autoscaling.
- The existing `serakki.dev` DNS zone is data-only, pinned to ID `925582`.
  Every live record must belong to an application workspace except existing
  `google-site-verification=` TXT records. Zone settings remain data-only.
  Application workspaces own their website/API and mail records; production
  owns the apex through a native Pull Zone alias and has no `www` alias.

DNS already uses Bunny's `kiki.bunny.net` and `coco.bunny.net` nameservers.
No registrar change or empty replacement DNS zone is needed.

| Zone key | Purpose | Development domain | Production domain |
| --- | --- | --- | --- |
| `site` | Public website | `dev.serakki.dev` | `serakki.dev` |
| `my` | Launcher and selectors | `my.dev.serakki.dev` | `my.serakki.dev` |
| `studio` | Browser Editor | `studio.dev.serakki.dev` | `studio.serakki.dev` |
| `game` | Browser Game | `game.dev.serakki.dev` | `game.serakki.dev` |
| `pack` | Public/protected game and landing packs | `pack.dev.serakki.dev` | `pack.serakki.dev` |
| `private` | API-owned resource objects | No public CDN | No public CDN |

Every storage zone is Standard tier, Frankfurt (`DE`), with S3 enabled at creation
and no replication regions. Five delivery
zones per environment have linked pull zones using European CDN delivery. The
private zone and state bucket have no pull zone. Storage credentials and private
objects must never be embedded in a frontend build.

Both environments bind `site`, `my`, `studio`, `game` and `pack` to their declared
DNS records and HTTPS hostnames. Four web zones serve application assets; the Pack
zone owns independent project media and immutable manifests. There is no `cdn.*`
domain or separate domain-publication switch.
`app.json.<environment>.dns` keeps each record's `name` and `type` together.
The `site` record uses Bunny `PullZone` in both environments, returning A/AAAA while allowing incoming
MX at that same hostname. Other static hosts use CNAME. The target CDN name,
domain and ID come from created resources. Mail DNS waits for the site DNS
replacement before it is created.
Generated `b-cdn.net` endpoints are also available for public files. Import/reconcile
existing website records before Terraform takes ownership of those names.

The `api` names (`api.dev.serakki.dev`, `api.serakki.dev`) point directly to Neon.
Their CNAME records are managed separately with the Function/domain resources.
My/Game query entry and Studio hash routing work at `/` without a CDN SPA fallback.
Website directory indexing
and cache behavior must be checked against the prerendered `/license/`, `/privacy/`,
`/board-demo/` and `/editor-demo/` documents during cutover.
Empty storage/CDN provisioning does not prove a working application or deep links.

Neon injects DATABASE_URL for its branch. Terraform supplies the three explicit
frontend origins and private S3 endpoint/bucket/credentials only to the Function;
none enter frontend builds. Pack CDN permits cross-origin manifest and media reads
for the website, Game, Studio and My. Managed Auth remains provisioned but the current shared data composition
does not use it or isolate users.

Pack delivery enables `token_auth_enabled` for the complete pull zone. One native
`bunnynet_pullzone_edgerule.public_packs` disables authentication only for
`https://<exact-pack-host>/public/*`, on both its custom and generated CDN host.
Other paths, including `/protected/`, require valid signed tokens even when cached.
Serakki, Mini and the landing currently publish only under `/public/<project-id>/`;
no private game content or player grants are provisioned yet. The generated token
key remains sensitive Terraform state; no extra manually entered secret is needed.
Application authentication and project grants must precede protected publication.
Storage origin access still requires its own credentials; a guessed storage URL
does not bypass CDN protection. These are ordinary CDN token/Edge Rules features,
without Edge Scripting or Shield add-ons.

`neon_branch_auth_config.app` configures the already-managed Auth integration
before Function deployment. `app.json.<environment>.auth` owns explicit settings:
Magic Links are enabled with a 15-minute expiration and new registration allowed;
the application name is `Serakki Dev` or `Serakki`. Localhost is enabled only for
dev. Trusted redirect origins are derived from that environment's exact My, Game,
Studio and API hosts, without wildcards or cross-environment entries. Email/password
settings remain unmanaged until explicitly selected. Config removal releases
management without resetting remote settings or deleting users; Auth enablement
remains owned by the separate `neon_branch_auth.app` resource.
Dev additionally trusts the exact HTTPS preview My/API origins under
`serakki.localhost:1355`; production never receives those local origins.

The pinned `hashicorp/random` provider creates a persistent 64-character signing
secret per workspace. `random_password.auth_session.result` enters only the API
Function as `SERAKKI_AUTH_SECRET`, with no public output or frontend build input.
`SERAKKI_API_ORIGIN` is the environment's fixed API origin for trusted callbacks.
Cloud preview reads the dev secret from private state after its image build and
passes it only to the API container; its callback origin is the local HTTPS API.

## Mail

Resend owns sending and catch-all receiving for `dev.serakki.dev` and
`serakki.dev`; individual Inbox resources are unnecessary. All incoming messages
are available through the Resend API and dashboard with its standard 30-day
retention. There is no local email archive or inbound processing service.

[`app/mail.tf`](app/mail.tf) publishes every DNS record returned by Resend,
including variable numbers of DKIM CNAMEs, SPF/Return-Path and inbound MX records.
Names are relative to the existing Bunny zone; dev records must remain under
`dev`. No DKIM key, delivery hostname or record count is copied into configuration.
`app.json.<environment>.mail` owns the region and sender local part.
The verification resource waits up to ten minutes for enabled sending/receiving
records to verify, then Terraform publishes `p=reject` DMARC and configures Neon SMTP.
DNS propagation can outlast that bound; a later apply retries the verification
gate without replacing the domain, API key or Auth integration.

Neon uses `smtp.resend.com:465`, username `resend`, the environment's generated
domain-restricted sending key, and `auth@dev.serakki.dev` or `auth@serakki.dev`.
The full-access account key stays in SOPS. Generated sending keys stay sensitive
in private Terraform state and never enter application builds or the publisher.

`argc infra-init <environment>` initializes the backend/providers and workspace,
then applies only Resend domain/key resources with Terraform's interactive
review. The API must register/update the domain before Terraform can know the
number and identities of its DNS records. There is no separate mail preparation
command. Follow init with the ordinary complete plan/apply. Repeat init when
changing domain settings, correcting Console-side drift or replacing the domain.
Routine deployments with unchanged domain settings use the complete plan directly.
`argc infra-mail-info <environment>` reads public live domain/verification/DNS
metadata without printing any key.

The one-time `argc infra-mail-adopt` command imports the existing production DMARC
and one apex MX into their new resources, plus 14 obsolete mail records into
temporary resources. [`mail-cutover.json`](mail-cutover.json) owns the reviewed
public snapshot and exact IDs. Before any import the command checks current DNS
and both workspace owners; partial retries skip only matching ownership. It
removes only its own temporary resource file, including on failure. It does not
apply, delete or edit remote DNS. The next ordinary plan shows the 14 retirements,
the reused MX update to Resend, the DMARC update and the new authentication DNS.
Do not run another Terraform operation while adoption is in progress.

Run these steps yourself to inspect each interactive plan. Build current artifacts
before the complete plan, which also deploys the API and runs pending migrations:

```sh
argc infra-provider-install
argc web-build dev
argc infra-init dev
argc infra-plan dev
argc infra-apply dev

argc web-build prod
argc infra-init prod
argc infra-mail-info prod
argc infra-mail-adopt
argc infra-plan prod
argc infra-apply prod
argc infra-dns-audit
```

The Resend phase inside init registers only domain/key resources; every apply
remains interactive. Do not approve a production plan until it contains the expected
Webglobe retirements and Resend replacement records. The lower-level
`argc infra-dns-import <environment> <exact resource address> <record ID>` remains
available for exact state-only adoption.
The helper passes Bunny's native `zoneID|recordID` import identity; provider state
retains the numeric record ID. Changing a DNS record's type replaces that record.
Review the site CNAME-to-PullZone replacement before the incoming MX is added.
Preserve Google verification TXT records. `argc infra-dns-audit` compares both
workspace states with the live zone and fails for any other unmanaged record,
missing record, drift or duplicate ownership. It exports only public DNS fields.
The pinned Bunny provider removes a missing managed record during refresh, so a
normal plan/apply recreates it from configuration. Unmanaged records, including
the Google verification exception, have no automatic restoration guarantee.

## Credentials

[`secrets.example.json`](secrets.example.json) documents the encrypted bootstrap
payload. `argc infra-secrets-init` builds it automatically:

| Value | Source |
| --- | --- |
| `BUNNYNET_API_KEY` | Your Bunny account API key, entered at a hidden local prompt |
| `NEON_API_KEY` | API key for the confirmed Neon organization, entered at a hidden local prompt |
| `RESEND_API_KEY` | Full-access Resend account API key, entered at a hidden local prompt; existing setups add it with `argc infra-secrets-edit` |
| `STRIPE_SECRET_KEY` | Supplied Stripe API key, added with `argc infra-secrets-edit`; normal app plan/apply maps it to the provider's `STRIPE_API_KEY` environment variable |
| `STRIPE_PUBLIC_KEY` | Stripe publishable key retained in SOPS for later application integration; currently unused |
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

## Stripe foundation

[`app/stripe.tf`](app/stripe.tf) configures the official
[`stripe/stripe`](https://registry.terraform.io/providers/stripe/stripe/0.3.0/docs)
provider, pinned to `0.3.0` in `app/main.tf` and the application lockfile.
`argc infra-lock` records its checksums for all six supported desktop/server platforms.
`argc infra-init <environment>` installs the pinned registry package.

`argc infra-plan` and `argc infra-apply` map the SOPS `STRIPE_SECRET_KEY` to
`STRIPE_API_KEY` inside the Terraform child environment, without a plaintext
tfvars file or a key in command arguments. Both workspaces currently use that
same supplied credential. There is no account-owner or test/live-prefix check;
the chosen key determines the Stripe account and mode. Inherited Stripe keys and
connected-account overrides are cleared before SOPS loads the configured secrets.
Hosted builds, the static publisher and Docker preview processes receive no Stripe keys.

`stripe_product.license` manages two digital products per workspace:

| License identity | Stripe product | Access |
| --- | --- | --- |
| `serakki` | Serakki | The full game |
| `studio` | Serakki Studio | Creating and editing game projects |

The keys match [`0002-license-seed.ts`](../src/database-migration/migration/0002-license-seed.ts).
Product metadata records the raw `license` identity and `environment` workspace.
Each workspace owns separate Stripe-generated product IDs, even when both use the
same credential. The nonsecret `stripe_products` output maps license identities
to those product IDs. `serakki-mini` remains outside the paid catalog.

Products have no prices yet. Amounts, currencies, tax categories and access
duration await the concrete offer; neither product implies a subscription or
unlimited access. Webhook registration follows an implemented payment receiver.
Checkout and license fulfillment remain application work. Managed Payments
activation remains Stripe onboarding, and enabling it for purchases belongs to
the Checkout API integration. The provider declaration alone does not activate it.
No separate Tax registrations or Invoicing resources are provisioned.

The publishable key is not needed for redirecting to a hosted Checkout URL and is
not injected into frontend builds. Stripe does not yet enter the API runtime.
Add the encrypted Stripe entries after bootstrap. Complete application plan/apply
now requires `STRIPE_SECRET_KEY` for the product resources; `STRIPE_PUBLIC_KEY`
remains unused. `infra-check` mocks Stripe and never uses cloud credentials.

## Pinned local Neon provider

The current fork is `marek-hanzal/neon` `0.17.0-serakki.4` at commit
`b17bcbd83da56b3e3220ac48be91e0bec01276f1`, in sibling `../terraform-provider-neon`.
The SMTP commit is published on the maintained branch. There is no registry release;
installation builds the exact source and verifies all six binary digests.
Do not change a binary under an already pinned version.

`codex/serakki` is the maintained branch of our fork. The manifest records that
branch together with an exact commit, version and six binary digests.
`argc infra-provider-install` clones the fork's configured branch into the sibling
path when absent, checks out the exact commit, and fetches the branch to verify
that it still contains the pin. It uses the provider's mise toolchain to build
all six platforms. An existing checkout must already be clean at the pinned
commit; installation never resets local changes or follows a moving branch HEAD.
Deploy never fetches or selects a new pin. Every app operation checks
all binary digests and writes `.out/terraform/provider.tfrc` with explicit local
mirrors for Neon, Resend and the standalone script provider below. Other providers use the
registry.
After changing a pin, run `argc infra-init <environment>` to install the locked
provider in that Terraform checkout before plan/apply.
Inherited Terraform CLI configuration is cleared; global overrides are not used.
The checkout's ignored build outputs are not part of its clean-source check.

## Pinned local Resend provider

[`marek-hanzal/terraform-provider-resend`](https://github.com/marek-hanzal/terraform-provider-resend)
is maintained on `codex/serakki`, forked from `y0n0zawa/terraform-provider-resend`
`v1.0.1`. [`resend-provider.json`](resend-provider.json) pins published commit
`eb38d77516052ee3ff5faa4470ccad2cbfe06951`, version `1.0.1-serakki.1` and
six binary digests in sibling `../terraform-provider-resend`. The fork adds typed
sending/receiving settings and read-back, complete DNS values, bounded verified
readiness, DNS-hash re-verification and truthful HTTP failure/key ownership.
`argc infra-provider-install` builds and verifies this mirror alongside Neon and
Script. No registry release or global Terraform override is required.

## Standalone script provider and migration gate

[`marek-hanzal/terraform-provider-script`](https://github.com/marek-hanzal/terraform-provider-script)
is a separate Go repository using the Terraform Plugin Framework, checked out in
`../terraform-provider-script`. [`script-provider.json`](script-provider.json) pins
its repository, clean source commit and six binary SHA256 digests for version
`0.1.0`. There is no Terraform Registry release. `argc infra-provider-install`
clones each missing provider, checks out its exact commit and builds all three
pinned repositories. Existing checkouts must be clean at their pinned commits;
all app operations verify the pinned mirrors. The public script provider source is
cloned over HTTPS without GitHub authentication. Direct registry installation is
excluded for every local provider address.

`script_run.migration` gets the prebuilt
`.out/web/<environment>/migration/migrate.mjs`, its expected SHA-256, a bounded
300-second timeout, and an explicit sensitive environment containing only
`DATABASE_URL = neon_project.app.connection_uri`. It runs Node directly without a
shell and inherits no Terraform/SOPS cloud environment. The provider is generic:
`environment` can contain arbitrary string variables, and the JS entrypoint owns
its idempotency, SQL and any multi-file ordering. Kysely owns Serakki migration
history and transactional migration locking. The provider never queries history.

Create/Update run the artifact when code or explicit input changes, record success
only after exit zero, and discard child output to avoid credential leaks. Read,
plan and Delete never execute JS; Delete does not roll back or remove data. The
expected hash is checked before launch. Failure or cancellation can leave effects;
a later apply may rerun, so the program must be idempotent. Environment values are
sensitive configuration in private state; no output or credentials become computed
state. The Function explicitly depends on successful script execution, and deploy
publishes static files only after successful Terraform apply.

The API bundle is packaged by `argc web-build dev|prod` into
`.out/web/<environment>/api.zip`, using fixed ZIP metadata. The same build prepares
the standalone migration artifact; no database credentials or SQL execution are
needed during build. Plan/apply gets its
absolute path via `TF_VAR_api_archive`. Rebuilding identical bytes preserves the
hash; code/env changes deploy the same Function in place. Deploy waits for an
active successful deployment before proceeding. Auth enablement is on database
`app`; no Auth users or OAuth credentials are created. Selected Auth settings and
custom SMTP are managed by `neon_branch_auth_config.app`. API outputs contain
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

# Enter Bunny, Neon and Resend account API keys at hidden local prompts.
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
argc infra-mail-adopt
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

`argc deploy dev|prod` builds the five applications, separate Pack content, the migration artifact and the
standalone static publisher, displays
a fresh interactive Terraform plan, runs migrations before the Function during
apply, uploads changed non-HTML files before changed HTML, then purges the
five static pull zones. Old static files remain available to already-open tabs.
The publisher reads each target's zone credentials once and lists each local
parent directory once. Files with matching length and SHA-256 are skipped;
missing or invalid Bunny checksums require upload. This also reuses files uploaded
by the previous Bunny CLI deployment. There is no local upload cache and no
deletion of old remote objects. Only the Bunny key reaches the compiled publisher;
Neon and Terraform backend credentials are removed after reading public outputs.
The Function bundle's publication remains pending until all media upload batches
settle, its immutable readiness receipt is uploaded, and the API atomically
activates that candidate in PostgreSQL. Failed uploads never advance the active
catalog or HTML. Seed projects are inserted once and are not overwritten by deploy.
The release is coordinated rather than atomic across five hosts; inspect a failed
HTML publication or purge before retrying.
Every successful run activates the candidate and purges all five zones, including
zero-upload retries after an interrupted publication.
The first move from the obsolete pre-pack database game payload requires a complete
new publication: old catalog entries cannot load under the new API until activation.
Projects and saves are retained; no legacy reader or automatic data reset is added.
Later pack-based deployments retain the previous active catalog on upload failure.
Moving existing content from Game storage to the new project-scoped Pack paths
requires one initial upload; subsequent deployments reuse matching Pack objects.

Publication reports hashing and remote comparison before showing the upload/skip
plan. Each phase reports its start, completion and elapsed time, with an update
every two seconds while work is pending. Upload feedback separates bytes streamed
into requests from files confirmed by Bunny; it also names receipt publication,
API activation, HTML publication and CDN purges. Feedback stops on success,
failure or interruption, including while a server response is pending.

After `argc web-build dev|prod`, run `argc web-publish-plan dev|prod` for a
read-only comparison against the existing environment's Terraform outputs and
live Bunny directory checksums. It reports upload/skip counts and bytes without
applying Terraform, uploading files, activating the API or purging caches.

Bunny's first certificate request can precede DNS propagation and report that the
domain is not pointing to its servers. Check public DNS and repeat plan/apply
after it resolves; certificate/hostname changes stay Terraform-owned.

After each publication run `argc web-smoke <environment>` and `argc api-smoke
<environment>`. `web-smoke` also checks the uploaded nonsecret
`public/health.json` returns success and `protected/health.json` returns 403
without a token. This proves the configured exception after real edge deployment.
Check `/license/`, `/privacy/`, `/board-demo/` and `/editor-demo/`,
asset MIME/content, unknown-path 404, and HTTP-to-HTTPS redirect as appropriate.
Frontends allow direct requests without a Referer; browser caching is 60 seconds
and CDN caching 300 seconds.

`argc infra-dns-info` reads the live zone's public records for pre-change snapshots
and exact post-change comparison. The 2026-10-15 cutover snapshot and plan/apply
evidence are under local `.out/infra/cutover/`. That cutover imports the eight
previous website A/AAAA records and the old `www` CNAME, retires them through
Terraform, and gives the apex a fresh CNAME with automatic flattening. That website
cutover preserved the old mail records; the separate Resend cutover retires them
and preserves only Google verification TXT records outside Terraform ownership.
Future recovery changes must
likewise be expressed in a reviewed Terraform plan; do not recreate the zone or
blindly restore its complete old snapshot over newer records.

## Verification

`argc infra-format` formats HCL. `argc infra-lock` refreshes the pinned provider
checksums in isolated roots without accessing remote state; commit both lockfiles.
All three local providers include all six macOS/Linux/Windows x64/arm64 packages.
`argc infra-check` validates isolated copies with backend initialization disabled,
then runs plan/apply regressions for both environments. Bunny, Neon and Script
are mocked; the real Resend provider talks only to a local in-memory HTTP fixture,
which proves root HCL registration, returned DNS cardinality and identity wiring.
Validation never invokes the migration artifact or a database. It
needs no cloud secrets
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
