# Infrastructure operations

Run commands from the repository root through [`Argcfile.sh`](../Argcfile.sh).
[`mise.toml`](../mise.toml) pins the tools; `argc <command> --help` owns arguments.
The provider distribution supports macOS arm64/amd64 and Linux amd64 for the
existing hosted repository gate. Linux arm64 and Windows binaries are not distributed.

Terraform owns Bunny hosting/storage/DNS, static publication through S3 Sync,
Neon PostgreSQL/Auth/Functions, Resend mail and Stripe products. The CLI only
bootstraps the state bucket, prepares artifacts, admits credentials/workspaces
and coordinates deployment. Application
SQL and migration history belong to Kysely; the script provider gates Function
deployment on successful execution. [`ARCHITECTURE.md`](../ARCHITECTURE.md) owns the root Start application, Auth and Pack behavior; [`DEVELOPMENT.md`](../DEVELOPMENT.md) owns preview.

## Configuration owners

| Owner | Contract |
| --- | --- |
| [`backend.json`](backend.json), [`bootstrap/main.tf`](bootstrap/main.tf) | Private S3 state bucket/region; bootstrap imports that existing bucket in workspace `default` and reads the existing DNS zone. |
| [`app.json`](app.json), [`app/main.tf`](app/main.tf) | Complete `dev`/`prod` settings and exact provider constraints; each consumer selects one environment. Bootstrap and zone-wide audit require the same DNS zone in both blocks. |
| [`app/storage.tf`](app/storage.tf), [`app/dns.tf`](app/dns.tf) | Storage, CDN, hostnames and DNS; resource IDs/targets come from Terraform rather than copied credentials or CDN names. |
| [`app/publication.tf`](app/publication.tf) | Admitted static file sets, receipt/metadata/HTML dependency barriers, native Bunny purge actions and filtered project cleanup. |
| [`app/mail.tf`](app/mail.tf), [`app/auth.tf`](app/auth.tf) | Resend registration, returned DNS, verification, restricted sending key and Neon Auth/SMTP settings. |
| [`app/database.tf`](app/database.tf), [`app/functions.tf`](app/functions.tf), [`app/migration.tf`](app/migration.tf) | Database, managed Auth enablement, API deployment/domain and migration ordering. |
| [`app/stripe.tf`](app/stripe.tf) | Workspace-specific digital products keyed by the application's `serakki`/`studio` license identities. |
| [`provider/neon.json`](provider/neon.json), [`provider/resend.json`](provider/resend.json), [`provider/script.json`](provider/script.json), [`provider/s3sync.json`](provider/s3sync.json) | Custom provider release tags, source commits, versions and binary SHA-256 pins. |
| [`secrets.example.json`](secrets.example.json), [`.sops.yaml`](../.sops.yaml) | Credential names and public age recipients; secret values belong only in SOPS ciphertext/private state. |

Application workspaces own all website/API/mail DNS records except existing
`google-site-verification=` TXT records. Zone settings and nameservers stay
outside Terraform ownership. The site uses Bunny's native `PullZone` DNS alias,
which permits incoming MX at the same name; other static hosts use CNAME and API
DNS points directly to Neon's computed domain target. There is no `www` alias or
separate domain-publication switch. Import/reconcile pre-existing records before
Terraform takes ownership; do not replace the DNS zone.

Storage zones are Standard S3 with no replication; delivery uses European CDN
routing. The private application zone and state bucket have no public CDN.
Completed packs use independent `public`, `premium` and `community` Storage/Pull
Zones. Public holds Mini and landing packs; Community starts empty. Premium holds
Serakki and requires tokens by default on both custom and generated Bunny hosts.
One edge rule permits their exact HTTPS `/catalog.json` URLs and reserved
HTTPS `/catalog/*.avif` patterns without tokens. The entire `catalog/` namespace belongs to
public preview artwork; publishers use flat SHA-256 AVIF names and never put
project content there. Bunny's wildcard is not a single-segment filename guard.
Project/release/media paths and `health.json` remain protected. The anonymous
zones cannot read Premium's storage origin. Token issuance
and license checks follow in a separate application change; origin credentials
remain separate from CDN tokens. Terraform drops the old mixed `pack` zone and
its bindings, with no content migration or compatibility alias.

The root Start app publishes documents on `serakki.dev` (`dev.serakki.dev` in dev)
and its application assets on `cdn.serakki.dev` (`cdn.dev.serakki.dev` in dev).
`site` and `cdn` replace the former My/Game/Studio deployment units. Game content
stays in the independent Public/Premium/Community owners above.

The `site` Storage Zone serves actual prerendered documents first, then its emitted
`/_shell.html` through native `custom_404_file_path` and `rewrite_404_to_200` for
missing extensionless paths. Missing assets retain real 404 responses. The CDN
Storage Zone has no document fallback and enables CORS for JavaScript, CSS, fonts
and shared application media. Vite emits direct CDN asset URLs; no Node redirect
is involved in an asset request.

Before Storage, the site's priority-zero `start_server` Edge Rule forwards
`/_server`, `/api`, `/.well-known` (including descendants) and `/health`, with
query strings admitted on every root, to the technical Neon Function
origin using the native `OriginUrl` action and `%{Request.Path}` (including query).
It disables edge/browser caching, sets the technical origin Host and supplies the
public forwarded host/protocol. The site Pull Zone accepts POST and preserves
Set-Cookie. Dynamic failures return the Function response and cannot become a SPA
shell. Auth receives the same public origin through `SERAKKI_APP_ORIGIN`; the
technical `api.serakki.dev` hostname does not become a browser RPC interface.

These are supported by the pinned provider's
[Edge Rule schema](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone_edgerule.md),
[Pull Zone schema](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone.md)
and Bunny's [request variable expansion](https://docs.bunny.net/docs/edge-rules-variable-expansion).
Terraform mock tests prove the declared graph and configuration, not live CDN
behavior. Shell publication retains the existing non-atomic deployment window.

Terraform passes all three channel origins and the sensitive Premium Pull Zone
`token_auth_key` directly into the API as `SERAKKI_PUBLIC_ORIGIN`,
`SERAKKI_PREMIUM_ORIGIN`, `SERAKKI_COMMUNITY_ORIGIN` and `SERAKKI_PREMIUM_KEY`.
Bunny creates the key; there is no additional SOPS input or copied credential.
The key stays in private Terraform state and the API runtime, never public
outputs, builds, local publication admission or Portless. Web preview loads
it only inside its application child. Premium also blocks its root path and leaves token IP binding
disabled. Directory scope belongs to each signed token, not a Terraform resource
per license; SQL remains authoritative for assignments and their time windows.
The pinned [Bunny provider](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone.md)
already exposes the needed settings and sensitive key;
its [edge rule resource](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone_edgerule.md)
owns the public metadata/artwork exception.

Every channel publishes its strict `catalog.json` with its channel identity;
the sidecar contains no game list or mirrored filesystem index.
Browser builds receive the three base origins as the JSON
array `VITE_SERAKKI_CATALOG_URLS`; readers discover channel identity from the
sidecar, never host spelling. Local previews use ports 4178/4179/4180 and keep
premium project paths closed; `argc preview-web` reads all three deployed dev CDNs.
`web-smoke` verifies each sidecar and the unsigned premium rejection separately.

Terraform supplies `SERAKKI_CATALOG_STORAGE` only to the API runtime: a sensitive
JSON array pairing each channel URL with its own S3 endpoint, region, bucket and
read-only password. The API lists current project directories and reads canonical
`<project>/pack.json` manifests through the native S3 SDK; it does not maintain a
second catalog in SQL or sidecars. Read-only storage keys permit discovery without
granting writes or issuing Premium delivery tokens. They stay in private state
and the API container, never public outputs, builds, local publication admission
or Portless; failed preview startup clears them before cleanup calls.

## Local setup and first bootstrap

On a new checkout, install the pinned tools and project dependencies, then validate:

```sh
mise install
argc infra-check
```

The mise postinstall hook runs `argc install`, installing JavaScript dependencies
and the available host provider binaries. This creates no cloud resources and
needs no provider source checkout or Go. See [setup details](../DEVELOPMENT.md)
for direct installation and mise hook failure behavior.
For an existing installation, restore the private age identity before using SOPS;
keep the existing backend and ciphertext. Only a genuinely new backend uses:

```sh
argc infra-bootstrap-create
argc infra-secrets-init
argc infra-secrets-edit
argc infra-bootstrap-init
argc infra-bootstrap-plan
argc infra-bootstrap-apply
```

The Bunny CLI profile must already target the intended account. `create` makes
only the private S3 state zone and is the single exception to Terraform resource
creation: the backend must exist before initialization. Bootstrap apply imports
it and reads DNS; it does not recreate either. Missing storage with existing
metadata/secrets is a recovery case, not permission to create an empty backend.

`infra-secrets-init` prompts privately for Bunny, Neon and full-access Resend keys,
fetches/checks the state zone's S3 credentials, and encrypts them. Add the Stripe
entries through `infra-secrets-edit` before a complete application plan/apply.
Initialization never overwrites existing ciphertext.

Before the first deployment of each environment, run `argc web-build <environment>`
and `argc infra-init <environment>`, then use the deployment workflow below.
Init installs the backend/providers, creates/selects the explicit workspace, and
interactively applies only the Resend domain/key resources. Registration must
happen before a complete plan can know the returned DNS cardinality.

## Routine deployment

```sh
argc deploy dev
argc web-smoke dev
argc api-smoke dev
```

Use `prod` for production. Deploy builds the root Start application, Pack content,
Function ZIP, migration program and credential-free publication inputs; a fresh
interactive Terraform apply then provisions resources and publishes static files.
Builds receive no cloud credentials.
There is no destroy command, auto-approve or `prevent_destroy` policy: inspect the
plan, including deliberate deletions, before confirming it.

For a change requiring separate inspection, prepare current artifacts with
`argc web-build <environment>`, then use `argc infra-plan <environment>` and
`argc infra-apply <environment>`. Plan saves an ignored private binary plan and
DOT graph under `.out/terraform/`; apply produces its own fresh interactive plan.
Read deployment metadata with `argc infra-info <environment>` or whitelisted live
Function metadata with `argc api-info <environment>`. These output readers need
no installed provider binaries. `argc web-publish-plan <environment>` aliases the
complete `infra-plan` for an already prepared build. It refreshes infrastructure
and publication state without apply, upload or purge.

The API's `DATABASE_URL` comes from Neon; private S3 credentials and the persistent
workspace signing secret reach only the API. Managed Auth enables account entry;
the current data composition still shares persisted data among authenticated users.
Auth settings and exact trusted origins come from the environment configuration
and HCL. Dev additionally trusts the declared HTTPS root preview origin;
production receives no local origins. Removing Auth configuration releases its
management without resetting remote settings or deleting users; the separate
Auth resource owns enablement.

Stripe's secret key determines the account and mode; commands do not validate
its owner or test/live prefix. Plan/apply maps SOPS `STRIPE_SECRET_KEY` to the
provider's `STRIPE_API_KEY` only in the Terraform child. The publishable key is
currently unused. Each workspace has separate product IDs; prices, Checkout,
fulfillment, webhooks and tax setup remain application/payment work. Builds,
publication admission and web preview receive no Stripe credentials.

## Provider installation and pin changes

Each custom provider publishes binaries in its own repository:
[Neon](https://github.com/marek-hanzal/terraform-provider-neon/releases),
[Resend](https://github.com/marek-hanzal/terraform-provider-resend/releases),
[Script](https://github.com/marek-hanzal/terraform-provider-script/releases),
[S3 Sync](https://github.com/marek-hanzal/terraform-provider-s3sync/releases).
Exact tags, commits and digests live in the linked manifests. Releases contain
macOS amd64/arm64 and Linux amd64 executables, `SHA256SUMS` and `provenance.json` recording source,
Go toolchain, build flags, hashes and sizes. No Terraform Registry publication or
Serakki-hosted provider release is involved. Never replace published assets or
change bytes under an existing pinned version.

`infra-provider-install` downloads only the host's pinned HTTPS release assets,
checks manifest SHA-256, and atomically publishes each executable into
`.out/terraform/mirror`. Failed/corrupt downloads preserve the previous artifact
and remove temporary files. Asset names include the platform; mirror executable
names use Terraform's canonical `terraform-provider-<name>_v<version>` spelling.
Unsupported hosts fail before downloading. Installation never clones, fetches,
trusts or compiles provider source, and has no sibling-checkout dependency.
After all downloads verify, it refreshes existing current-pin host cache directories
under `infra/app/.terraform/providers` with staged copies of the verified binaries.
This removes old sibling build links without running Terraform, SOPS or cloud
operations; other providers, versions, platforms and backend metadata are untouched.
A fresh checkout remains mirror-only until init.

Schema/runtime operations verify the actual initialized host cache artifacts
under `.terraform/providers`, accept only the local cache/mirror, and write
`.out/terraform/provider.tfrc`, excluding all four custom addresses from direct
registry installation. Other providers use the registry. State/output readers,
DNS audit and force-unlock retain backend/credential admission without provider
admission. Inherited Terraform CLI configuration is cleared.

To change a pin, publish a new immutable provider release, update its manifest
and exact HCL constraint, then run `argc infra-provider-install` and
`argc infra-lock`. Review/commit both lockfiles and the manifest/HCL together;
run `argc infra-init <environment>` before plan/apply in each initialized checkout.
`infra-lock` selects exact constraints directly through `terraform providers lock`
in isolated roots, without backend initialization or provider execution. A changed
exact version replaces only that provider's lock entry. Custom providers lock only
the installed host platform and preserve existing cross-platform hashes; new
versions need locking on each supported host whose hash is not yet recorded.
Registry providers retain the explicit platform lists in the command. Existing
six-platform manifest/lock metadata does not require 18 local binaries.

The Neon fork owns Functions, managed Auth configuration and custom domains;
there is no CLI/local-exec infrastructure fallback. The Resend fork owns typed
sending/receiving settings, complete returned DNS and bounded verification.
The standalone Script provider executes prepared JavaScript as described below.
S3 Sync `0.1.2` owns file-set diff, AWS SDK transport/retries, acknowledged
inventory in Terraform state and explicitly filtered cleanup. There is no local
upload cache or sibling provider source dependency.

## Mail

Resend provides sending and catch-all receiving at each environment's site
domain. Incoming messages live in Resend's API/dashboard with standard retention;
there is no local archive or Inbox resource. HCL publishes every returned DKIM,
SPF/Return-Path and inbound MX record using Resend's identities/cardinality.
Names remain relative to the existing zone and dev records must stay under dev.
The site's DNS replacement precedes mail DNS to avoid a CNAME/MX collision.

After DNS, verification waits up to ten minutes for enabled sending/receiving.
Only success admits `p=reject` DMARC and Neon SMTP, using the generated
domain-restricted sending key. Account keys stay in SOPS; generated keys remain
sensitive in private state. A propagation timeout can be retried with a later
apply without replacing the domain/key/Auth integration.

Repeat `infra-init` when changing domain settings, repairing Console-side drift
or replacing a domain, then inspect the complete plan/apply. Routine unchanged
domains go directly through deploy. `argc infra-mail-info <environment>` reads
public domain, verification and DNS requirements without printing keys.

To import an existing DNS record into Terraform state, use `argc infra-dns-import
<environment> <exact resource address> <record ID>`; it passes Bunny's native
`zoneID|recordID` identity. Record type changes replace records. Preserve Google
verification TXT records. `argc infra-dns-info` reads public live DNS;
`argc infra-dns-audit` compares both workspace states against the zone and fails
on other unmanaged records, missing records, drift or duplicate ownership.
A normal plan/apply restores missing managed records; unmanaged records have no
automatic restoration guarantee. Recovery must reconcile a reviewed plan rather
than restore an old full-zone snapshot over newer records.

## Migration and publication boundaries

The Script provider checks the prepared migration's SHA-256 and runs Node directly,
without a shell, with a 300-second bound and an explicit child environment
containing only `DATABASE_URL`. It inherits no Terraform/SOPS cloud environment.
Kysely owns SQL, history and transactional migration locking. Create/Update record
success only after exit zero and discard child output; Read, plan and Delete
never execute JavaScript, and Delete never rolls back data. Failure/cancellation
may leave effects, so the program must be idempotent and safe to rerun.
Successful migration and Auth configuration precede Function deployment. Identical
Function bytes retain their hash; code/environment changes update the Function in place.

`app-build` uses the root Vite/Start build. Cloud Nitro's standard Fetch preset
emits the Node entry; dependencies and dynamic imports are inlined into
`index.mjs`. `web-build` copies that entry outside the checkout, imports it without
repository packages, and fetches `/health` without a database before creating the
fixed-timestamp root-entry ZIP. This checks the actual prebuilt Neon deployment
shape locally; it does not prove a deployed Neon runtime. Neon never compiles the
source or installs dependencies during deployment. The pinned provider also
rejects archives above the API's 32 MiB compressed limit.
See the current [Neon Function runtime contract](https://neon.com/blog/neon-functions-backend-logic-next-to-your-data)
for its Fetch default export and Node.js 24 runtime.

`web-build` prepares publication inputs; `infra-plan` and `infra-apply` repeat
local admission before loading credentials. This `web-deployment` operation
rehashes all five static target manifests and validates their packs, resource bodies and exact
current readiness receipt. Its credential-free `deployment.json` contains local
paths, SHA-256 hashes, content types and cleanup ownership; it performs no remote
I/O. Terraform owns publication in one dependency graph: ordinary assets across
all five targets → exact current readiness receipt → three channel catalogs and
current pack documents → the root frontend HTML set → native Bunny purge actions →
cleanup. Failed prerequisites block all later publication steps.

Each S3 Sync resource uses a bulk remote listing and its acknowledged Terraform
inventory to upload only changed or missing files. AWS SDK for Go v2 owns bounded
retries and complete request-body replay, including short-lived `NoSuchBucket`
after zone creation. Partial successful uploads persist in resource state for
recovery. The portable opaque ETag mode uploads existing unacknowledged files once
on adoption; later applies use the recorded hashes and Bunny ETags for diff.

Project media lives at `<project>/assets/<body-hash>.avif|ogg`, shared across
resource UIDs and config changes only within that project. Public/Premium/Community
default to one-year edge/browser caching. One hostname-independent
`UrlExtension = json` rule per channel explicitly overrides CDN TTL to 300 seconds
(including with Smart Cache enabled), browser TTL to 60 seconds and `Cache-Control`
to `public, max-age=60` (`private` for Premium). This covers manifests, channel
sidecars, health and readiness receipts without `immutable`. A complementary
non-JSON header rule preserves one-year `public`/`private` caching with `immutable`;
excluding JSON makes the rules independent of execution order. Cache rules never
bypass token authentication. The document and application asset zones retain 300/60-second defaults;
private storage has no CDN.

Every apply requests purges for the document and application asset zones and exact mutable channel
`catalog.json`/`pack.json` URLs, including unchanged publication. Native Bunny URL
purges use `async = true`: Terraform waits for request acceptance; CDN propagation
is eventual. A rejected purge blocks cleanup, and the next apply requests purges
again. Accepted requests do not prove that every edge already serves the new
publication. Hashed media caches remain intact.

After purge acceptance, a separate S3 Sync prune resource for each published
project deletes only flat lowercase 64-hex `.avif`/`.ogg` filenames absent from
its current keep set. Arbitrary files, nested keys, other projects and old frontend
bundles are preserved. No pack snapshots are retained; older clients may require
a refresh. Failed cleanup is retryable through the same Terraform graph.

Publication is coordinated across hosts, not atomic. It currently does **not**
activate the candidate catalog in PostgreSQL; a separate activation mechanism is
still missing. The database keeps its prior active publication and expected pack
hashes; replacing a current pack does not update those values. A client refresh
cannot settle that deferred Game integration. Completed-pack
publication never seeds Studio projects or mutates existing authoring data. Do not treat a successful
upload or readiness receipt as proof that a new catalog is available through API.

## Credentials, state and recovery

SOPS encrypts `infra/secrets.enc.json` for the public recipient in `.sops.yaml`.
The private age identity defaults to
`${XDG_CONFIG_HOME:-$HOME/.config}/sops/age/serakki.agekey`; an explicit
`SOPS_AGE_KEY_FILE` must reference an existing absolute path outside the repository.
Back it up privately and restore it on future checkouts; do not generate a new
identity when the recipient/ciphertext already exists. Commit only ciphertext and
public recipients. Rotate with `argc infra-secrets-edit`; SOPS owns its temporary
decrypted editor file through `SOPS_EDITOR`/`EDITOR`.

Keys flow through pipes/process environments, not arguments, plaintext tfvars,
dotenv or logs. S3 application passwords are generated into sensitive state, not
copied into SOPS. Managed Auth needs no self-hosted `BETTER_AUTH_SECRET`. Database,
OAuth, session and storage secrets never belong in frontend builds. The Bunny CLI
profile is used only for state-zone creation/lookup; ordinary operations use SOPS.

Commands require explicit `dev` or `prod`; only init creates workspaces.
Backend admission checks bucket, key, region, S3 endpoint and workspace prefix.
Inherited AWS settings, Terraform debug logging and injected CLI flags are cleared
before credentials load. State keys are `bootstrap/terraform.tfstate` and
`workspaces/<environment>/app/terraform.tfstate`; workspaces separate ownership,
not account permissions. States share backend credentials.

Run only one Terraform operation at a time across all checkouts/machines.
`use_lockfile = true` detects an existing lock, but Bunny conditional writes do
not provide a reliable distributed mutex. For an interrupted operation, first
verify it has stopped, then use `argc infra-unlock <environment> <lock UUID>` with
the exact diagnostic UUID and Terraform's interactive prompt.

State contains passwords even when marked sensitive. SOPS protects its credential
file, not remote state. Bunny S3 has no object versioning or S3 SSE/SSE-C; keep
protected recovery snapshots outside Git. State, backend metadata, plans, private
keys and encrypted temporary files remain ignored. For certificate propagation
failures, inspect public DNS and retry plan/apply; hostname/certificate changes
remain Terraform-owned.

## Evidence and validation

`argc infra-format` formats HCL. `argc infra-check` initializes isolated copies
with the backend disabled, validates, and runs both environment suites without
cloud credentials or real state. Bunny, Neon, Script, S3 Sync and Stripe are mocked;
Resend's real binary talks only to a local in-memory HTTP fixture. This protects
HCL registration, returned DNS cardinality and identity wiring without executing
migrations or touching a database. Command/install admission regressions run via
`argc test test/scripts/infra.test.ts`.

Offline checks prove configuration and process boundaries. Release downloads and
checksum verification prove distribution/byte identity; only host runtime checks
prove executable compatibility. Live provider acceptance, TLS, deployment and
application behavior require separate authorized cloud operations. After deploy,
HTTPS smoke checks include Public/Community health and anonymous denial of Premium
health; also inspect deep links, MIME types, unknown-path 404 and HTTPS redirects.
