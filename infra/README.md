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
| [`stripe.json`](stripe.json), [`app/stripe.tf`](app/stripe.tf) | Product declarations and workspace-specific Stripe resources for `serakki-mini`, `serakki` and `studio`. |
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
Project manifests and media paths remain protected. The anonymous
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

The `/register` and `/login` entry paths also go to Node, with or without query
parameters. They render on the server rather than prerendering a form. Route
admission redirects a provider `error` query to a dedicated clean failure document
before any form can be displayed. Standalone outcome documents remain static.

These are supported by the pinned provider's
[Edge Rule schema](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone_edgerule.md),
[Pull Zone schema](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone.md)
and Bunny's [request variable expansion](https://docs.bunny.net/docs/edge-rules-variable-expansion).
The environment plan shows the declared graph and configuration. Publication retains the existing non-atomic deployment window.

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
sidecar, never host spelling. The local web build uses all three configured dev CDN origins. `argc preview-web`
starts only its prepared application and loads the deployed dev runtime configuration.

Terraform supplies `SERAKKI_CATALOG_STORAGE` only to the API runtime: a sensitive
JSON array pairing each channel URL with its own S3 endpoint, region, bucket and
read-only password. The API lists current project directories and reads canonical
`<project>/pack.json` manifests through the native S3 SDK; it does not maintain a
second catalog in SQL or sidecars. Read-only storage keys permit discovery without
granting writes or issuing Premium delivery tokens. They stay in private state
and the application runtime, never public outputs, builds, local publication admission
or Portless. Preview loads them only in its application child.

## Private account data preparation

The logical `my` S3/Storage/Pull Zone uses physical names `serakki-dev-user` and
`serakki-prod-user`, serving `user.dev.serakki.dev` and `user.serakki.dev`.
Both its custom hostname and generated Bunny
hostname require tokens for every path. It has no anonymous catalog exception,
SPA fallback, CDN write methods, stale delivery, or browser/edge caching.
Deployment publication and pruning never target this mutable user zone.

[`GET /api/my/storage`](../src/@routes/api/my/storage.ts) inherits the
[`/api/my` parent's live-session middleware](../src/@routes/api/my.ts).
The admitted account alone selects the exact
`/<user-id>/` directory, including its trailing slash. IDs must already be one
safe ASCII path segment; they are never normalized into another identity.
[`UserDataCdn`](../src/user-data/service/UserDataCdn.ts) issues Bunny's native
HMAC-SHA256 directory grant for five minutes using Effect Clock. The returned
`baseUrl` carries the directory token in its path, so ordinary relative file URLs
retain authentication. It grants reads, never storage credentials or writes.

Terraform supplies `SERAKKI_USER_DATA_ORIGIN`, sensitive `SERAKKI_USER_DATA_KEY`
and `SERAKKI_USER_DATA_STORAGE` directly to the Node Function. The last value is
server-only S3 connection JSON with `endpoint`, `region`, `bucket`, `accessKeyId`
and `secretAccessKey`. There is no new copied/SOPS credential. Local preview loads
these values from the dev Function runtime only after building; the frontend
build and shared preview proxy inherit no storage credentials or signing keys.

`POST /api/my/files` signs single operations or batches of at most 64 under the live account prefix. Its 128 KiB request body contains metadata only; direct uploads are bounded to 256 MiB and signatures include Content-Length. Raw browser S3 transfers omit cookies and app headers. GET/HEAD issue fresh signed redirects for lazy media. The browser never receives zone credentials. Provider enforcement of signed upload lengths still requires a live integration check.

The account prefix owns user files under the local namespaces `game/saves`,
`game/preferences`, `game/incidents` and `editor/projects`. Private file payloads
are absent from SQL. The pre-release deployment targets a fresh database baseline,
without compatibility readers or removal migrations.

## Local setup and first bootstrap

On a new checkout, install the pinned tools and project dependencies:

```sh
mise install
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

Before the first deployment of each environment, run `argc infra-init <environment>`, then use the deployment workflow below.
Init installs the backend/providers, creates/selects the explicit workspace, and
interactively applies only the Resend domain/key resources. Registration must
happen before a complete plan can know the returned DNS cardinality.

## Routine deployment

```sh
argc deploy dev
```

Use `prod` for production. The wrapper selects the workspace, admits the backend and pinned provider bytes, supplies an explicit local toolchain environment, and starts interactive Terraform apply. Terraform invokes the compiler during plan from known configuration; the compiler builds each configured game once, prepares the website, compiles Start/migration and returns admitted original-file inventories as public JSON. HCL owns source/channel selection, origins, Site/CDN placement, the deterministic API ZIP and all remote lifecycle. Builds receive no cloud credentials. There is no destroy command, auto-approve or `prevent_destroy` policy: inspect the plan, including deliberate deletions, before confirming it.

`argc infra-plan <environment>` performs the same build and saves an ignored private binary plan and DOT graph under `.out/terraform/`, without uploading, purging or executing migrations. The build can repeat for every plan. Stable output bytes/configuration and no remote drift produce `No changes`; no source-tree watcher or additional build cache is required. Applying a saved plan does not rebuild and requires its artifacts to remain unchanged; do not overwrite the shared web output before apply. `argc deploy` creates its own current interactive plan, with one compiler invocation.

The API's `DATABASE_URL` comes from Neon; private S3 credentials and the persistent
workspace signing secret reach only the API. Managed Auth enables account entry;
its verified identity selects the user's isolated storage prefix.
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

[`stripe.json`](stripe.json) feeds the existing `stripe_product.license` resources
directly. Product keys are stable license identities; `metadata.license` must match
the key and `metadata.type` declares `public` or `premium`. Mini is public; Serakki and Studio
are premium. Terraform owns `metadata.environment` and always supplies its workspace.
Names, descriptions and `active` use Stripe's native Product fields. No prices,
currency, Studio duration or `retention` terms have been chosen in this preparation.
The JSON is deployment input, not an application catalogue: runtime Stripe reads
and license fulfillment remain future application work. Existing SQL license
behavior remains in place until that integration replaces it.

Keep sold product identities in the declarations and set `active` to `false` when
retiring an offer; removing a key asks Terraform to delete its resource. New prices
and offers can add history over time. An ordinary temporary discount can use a
separate Stripe Coupon/Promotion Code instead of another Product; those resources
are not implemented here. Product metadata is mutable, so future fulfillment must
retain the purchased terms rather than reinterpret an old purchase from today's
metadata. Do not recycle a sold identity for different license rights.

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
registry installation. Other providers use the registry. `infra-unlock` retains
backend/credential admission without provider admission. Inherited Terraform CLI
configuration is cleared.

To change a pin, publish a new immutable provider release, update its manifest
and exact HCL constraint, then run `argc infra-provider-install` and
`argc infra-lock`. Review/commit both lockfiles and the manifest/HCL together;
run `argc infra-init <environment>` before plan/apply in each initialized checkout.
`infra-lock` selects exact constraints directly through `terraform providers lock`
in isolated roots, without backend initialization or provider execution. A changed
exact version replaces only that provider's lock entry. Native Terraform verifies
the installed host; custom lock entries also include macOS amd64/arm64 and Linux
amd64 hashes derived from the pinned executable SHA and canonical mirror filename.
The mirror contains exactly that single file, so these are Terraform's normal
package hashes without downloading other platforms. Existing valid hashes remain.
Registry providers retain the explicit platform lists in the command. Existing
six-platform manifest/lock metadata does not require 18 local binaries.

The Neon fork owns Functions, managed Auth configuration and custom domains;
there is no CLI/local-exec infrastructure fallback. The Resend fork owns typed
sending/receiving settings, complete returned DNS and bounded verification.
Script `0.2.0` provides public JSON from a plan-time compiler data source and preserves apply-time migration invocation. Its release ZIP and raw executable are both SHA-256 checked before installation; consumers need no provider checkout or Go.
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
Only success admits `p=reject` DMARC and Neon SMTP as the fallback for mail events
not owned by the webhook, using the generated domain-restricted sending key. Account keys stay in SOPS; generated keys remain
sensitive in private state. A propagation timeout can be retried with a later
apply without replacing the domain/key/Auth integration.

Managed Auth magic links use [`app/auth-mail.tf`](app/auth-mail.tf): the native
`neon_branch_auth_webhook` resource subscribes only to `send.magic_link`, after the
Function handler and public protocol routing are deployed. The webhook uses the
native Function URL, so it does not need an inbound browser Origin or login cookie.
Its JWKS signature and freshness are checked against the managed Auth endpoint.
JWKS uses jose's existing cache and 30-second refresh cooldown. A new key during
that cooldown can exhaust Neon's immediate retries; unresolved keys return a
retryable failure, and a later manual request can recover. There is no custom
key-rotation cache or guarantee of transparent recovery.
The generated sending key, sender, application name and trusted callback origins
are explicit Function environment values; the account-wide Resend key never reaches
the application. Login continues to mask account existence and provider failures.

The handler synchronously submits a branded HTML/plain-text email, using the signed
Neon event ID as Resend's idempotency key. The email contains only an expiring signed
link on the environment's site domain, which redirects to the exact managed link;
Neon still consumes/verifies the token. Retries have identical email bodies. The
four-second handler budget fits inside Neon's five-second per-attempt timeout and
15-second total retry window. Acceptance is best effort, with no delivery-status
webhook, database state or queue. Removing the Terraform webhook disables it before
handler teardown and resumes managed mail delivery.

Repeat `infra-init` when changing domain settings, repairing Console-side drift
or replacing a domain, then inspect the complete plan/apply. Routine unchanged
domains go directly through deploy.

To import an existing DNS record into Terraform state, use `argc infra-dns-import
<environment> <exact resource address> <record ID>`; it passes Bunny's native
`zoneID|recordID` identity. Record type changes replace records. Preserve Google
verification TXT records.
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

`build-web` accepts no environment and prepares local HTTPS output for checks and preview; `preview-web` only starts those prepared bytes and never runs migrations. Local and Terraform compilation replace the same `.out/web-build/{client,server}` application tree. The caller serializes builds/deploys and runs `build-web` after a Terraform build before local preview. Hosted Terraform instead invokes `infra/build.mjs`, whose repository-only source entrypoint accepts strict JSON inputs on stdin and publishes only an admitted JSON result on stdout. Diagnostic logs use stderr; Vite output is also retained in `.out/web/<environment>/build.log` for local failure diagnosis. The Script provider supplies only explicit PATH/HOME/TMPDIR (optional Windows SystemRoot); the compiler drops ambient overrides and compiles each source once. The data source depends only on known configuration, never changing infrastructure resources, so output hashes and `for_each` keys are available during plan.

The pinned Router patch under `patches/` serializes prerendered match freshness as
zero. Static documents are already stale when opened; wall-clock build times must
not change their HTML hashes. Live request timestamps and loader data retain their
original values. The patch is applied by normal dependency installation.

Cloud Nitro's standard Fetch preset emits the bundled `index.mjs`. Terraform's Archive provider creates a root-entry ZIP with normalized timestamps/mode; its size postcondition retains the 32 MiB compressed limit, also enforced by Neon. Original API and migration programs are hashed/admitted before publication. Neon does not compile source or install dependencies. The Script resource executes migrations only during apply; its data source never runs SQL or performs cloud writes.

The repository compiler admits original `application`, `website`, `public`, `premium` and `community` file inventories, including exact hashes, pack identities, media lengths and cleanup prefixes. HCL partitions application documents/assets and merges the separately admitted website pack into Public. It uses original file paths without a second staging copy or `deployment.json`. Terraform owns assets → current channel/pack metadata → frontend HTML → native Bunny purge actions → cleanup. Failed prerequisites block every later publication step.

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
sidecars and health metadata without `immutable`. A complementary
non-JSON header rule preserves one-year `public`/`private` caching with `immutable`;
excluding JSON makes the rules independent of execution order. Cache rules never
bypass token authentication. The document and application asset zones retain 300/60-second defaults;
private storage has no CDN.

Changes to frontend publication resources request Site/CDN purges. Changes to mutable channel resources request the current `catalog.json`/`pack.json` URL purges. A change may invalidate the complete corresponding group to keep the graph simple, but an unchanged apply requests none. Remote drift repairs also count as publication changes. Native Bunny URL purges are asynchronous: Terraform waits for acceptance, not global CDN propagation. A rejected action taints its trigger and blocks cleanup; the next apply retries even with the same build output. Hashed media caches remain intact.

After purge acceptance, a separate S3 Sync prune resource for each published
project deletes only flat lowercase 64-hex `.avif`/`.ogg` filenames absent from
its current keep set. Arbitrary files, nested keys, other projects and old frontend
bundles are preserved. No pack snapshots are retained; older clients may require
a refresh. Failed cleanup is retryable through the same Terraform graph.

Publication is coordinated across hosts, not atomic. My and cloud Game read the same trusted current S3 packs; PostgreSQL contains no game catalog, storage index or publication state. There is no `publication.json`, compiled API game list, readiness receipt or activation endpoint. Runtime `SERAKKI_DEFAULT_GAME` selects an exact configured source/project. Full Game admission verifies schema, writer, exact identity and actual pack hash; source ambiguity fails explicitly. Native installed games, private authoring projects and user persistence retain their independent owners.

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

## Formatting and development verification

`argc format` includes Terraform formatting; file/directory filters retain their
scope. `argc infra-plan <environment>` prepares the reviewable infrastructure and
publication plan. The dev deployment owns verification of actual provider, TLS,
CDN, managed Auth and application behavior. Command/install admission regressions
remain ordinary TypeScript tests under `test/scripts/`.
