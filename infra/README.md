# Infrastructure operations

<!-- @PLAYTEST Review the temporary Serakki zero-price configuration and current playtest publication at phase exit. -->

Run commands from the repository root through [`Argcfile.sh`](../Argcfile.sh).
[`mise.toml`](../mise.toml) pins the tools; `argc <command> --help` owns arguments.
The provider distribution supports macOS arm64/amd64 and Linux amd64 for local
infrastructure tooling and setup. Linux arm64 and Windows binaries are not distributed.
This provider-tool host matrix is independent of the [desktop installer targets](../wiki/_internal/engineering/development.md#checks-and-packaging).

Terraform owns Bunny hosting/storage/DNS, static publication through S3 Sync,
Neon PostgreSQL/Auth/Functions, Resend mail and Stripe products. The CLI only
bootstraps the state bucket, prepares artifacts, admits credentials/workspaces
and coordinates deployment. Application
SQL and migration history belong to Kysely; the script provider gates Function
deployment on successful execution. [`ARCHITECTURE.md`](../wiki/_internal/engineering/architecture.md) owns the root Start application, Auth and Pack behavior; [`DEVELOPMENT.md`](../wiki/_internal/engineering/development.md) owns preview.

## Configuration owners

| Owner | Contract |
| --- | --- |
| [`backend.json`](backend.json), [`bootstrap/main.tf`](bootstrap/main.tf) | Shared private S3 state bucket/region and nonsecret `zone_id` binding; bootstrap imports that existing bucket in workspace `default` and reads the existing DNS zone. |
| [`workspace.json`](workspace.json), [`app/main.tf`](app/main.tf) | Complete settings for each named workspace and exact provider constraints; each consumer selects one configured entry. Environment policy, including `auth.origins`, is explicit configuration. Bootstrap and zone-wide audit require the same DNS zone across entries. |
| [`app/storage.tf`](app/storage.tf), [`app/dns.tf`](app/dns.tf) | Storage, CDN, hostnames and DNS; resource IDs/targets come from Terraform rather than copied credentials or CDN names. |
| [`app/publication.tf`](app/publication.tf) | Admitted static file sets, receipt/metadata/HTML dependency barriers, native Bunny purge actions and filtered project cleanup. |
| [`app/game-catalog.tf`](app/game-catalog.tf), [`app/game-catalog.mjs`](app/game-catalog.mjs) | Fresh storage card artifacts, all-channel admission, S3 Sync publication and retryable exact purges before frontend HTML. |
| [`app/mail.tf`](app/mail.tf), [`app/auth.tf`](app/auth.tf) | Resend registration, returned DNS, verification, restricted sending key and Auth signing secret. |
| [`app/database.tf`](app/database.tf), [`app/functions.tf`](app/functions.tf), [`app/migration.tf`](app/migration.tf) | Database, self-hosted Better Auth API deployment/domain and migration ordering. |
| [`stripe.json`](stripe.json), [`app/stripe.tf`](app/stripe.tf) | Product declarations and workspace-specific Stripe resources and native Feature attachments for `serakki-mini` and `serakki`. |
| [`app/stripe-radar.tf`](app/stripe-radar.tf), [`app/stripe-tax-countries.mjs`](app/stripe-tax-countries.mjs) | Opt-in Radar tax-country list, refreshed from Stripe documentation during planning; the Block rule itself is Dashboard-owned. |
| [`provider/neon.json`](provider/neon.json), [`provider/resend.json`](provider/resend.json), [`provider/script.json`](provider/script.json), [`provider/s3sync.json`](provider/s3sync.json) | Custom provider release tags, source commits, versions and binary SHA-256 pins. |
| [`secrets.example.json`](secrets.example.json), `secrets.<workspace>.enc.json` | Credential names and each workspace's complete independent ciphertext; its SOPS metadata records the recipient derived from that workspace's private age identity. Secret values belong only in SOPS ciphertext/private state. |

Application workspaces own all website/API/mail DNS records except existing
`google-site-verification=` TXT records. Zone settings and nameservers stay
outside Terraform ownership. The site uses Bunny's native `PullZone` DNS alias,
which permits incoming MX at the same name; other static hosts use CNAME and API
DNS points directly to Neon's computed domain target. There is no `www` alias or
separate domain-publication switch. Import/reconcile pre-existing records before
Terraform takes ownership; do not replace the DNS zone.

## Desktop installers

[`app/download.tf`](app/download.tf) consumes the four fixed-name installers in
`.out/release/`: macOS arm64 DMG and Windows x64 EXE
for Serakki and Mini. Names use `serakki[-mini]-<arch>.<ext>`; the extension
identifies the platform and embedded metadata owns the version. Plan requires
the complete nonempty matrix and hashes the actual local files. No GitHub
Release, token, download cache or version lookup is
involved. `argc build-desktop` prepares unsigned local installers for its selected
mode/projects. Public release/deploy packaging explicitly requires macOS signing,
notarization and stapling.
`argc release <version>` prepares the version and local commit/tag, then builds
full Serakki and Mini through the same private desktop recipe, sharing current
game Builds and native website inputs between editions.

By default, `argc deploy <workspace>` builds both desktop editions with mandatory
macOS signing and notarization before infrastructure setup
and the complete hosted build/publication graph. It therefore publishes fresh
Serakki and Mini installers together with current hosted content. A failed desktop
build stops before any Terraform operation. After setup, deploy passes an
explicit `prepared` map of the three freshly built official project directories
to the hosted compiler. It admits these Builds without recompiling their games;
cloud website URLs and public files are prepared separately. Standalone plans
clear ambient maps and build sources normally. Explicit missing or invalid
prepared inputs fail without fallback. This is a handoff within one invocation,
not a persistent cache. Use an Apple Silicon Mac with Docker running; keep source
and generated output stable until publication finishes.

Mini goes to `public/download/`, Serakki to `premium/download/`. Two `s3sync_files`
resources use the existing storage providers and checkout-relative sources. The
provider rechecks local SHA-256 before writes, retains acknowledged remote body
identity and detects missing or changed remote files on refresh. Changed local
hashes replace the fixed-name objects even when the application version is
unchanged; identical acknowledged files need no upload. The first adoption from
the former Script publisher uploads each file once to establish provider inventory.
Unrelated objects are retained. Each edition uses
two upload workers; its existing provider allows one hour per request for large
installers on local uplinks.

Each edition purges its two exact URLs after successful reconciliation, including
remote drift repair. Fixed filenames make this non-atomic across installers: a
failed apply can leave some complete newer installers until retry. Browser caches
revalidate these mutable URLs. Premium retains its existing token requirement;
Public remains public. Hub links go through protected `POST /api/my/download`:
fresh SQL admits the edition-specific desktop Feature before a public Mini
redirect or exact-file one-hour Premium signature. The Hub and local packaging
support only native macOS arm64 (Apple Silicon) and Windows x64 for both editions; Linux uses the Windows build through Proton.

Default deployment rebuilds both editions, including when `.out/release/` is missing or
contains older packages. Existing files never skip that build. Normal provider
refresh repairs remote drift without a separate command or forced replacement.
Saved plans pin local hashes; changing their source bytes before apply fails
admission. No public manifest, release history table or new storage zone is
involved.

`argc deploy <workspace> --skip-binaries` skips desktop compilation, signing/notarization, installer uploads and installer purges. It compiles current hosted sources without a `prepared` handoff and selects the hosted publication/purge/cleanup terminal resources plus the independent user-data and HEAD policies. Their dependencies include current API, migration, mail, catalogues and hosting. Installer resources remain in configuration and state, and remote installer files remain untouched. `publish_binaries=false` suppresses eager local file hashing; both upload resources reject that value if accidentally included in a plan, so a full or installer-targeted apply fails before writes. This targeted deployment deliberately does not reconcile installer drift.

`argc infra-apply dev -- <Terraform arguments>` retains the same workspace,
credentials and backend admission for explicit saved-plan or scoped maintenance
applies. Arguments are passed literally to Terraform; ordinary publication uses
`argc deploy`.

Backend initialization reconfigures the already admitted bucket/key without
migrating state. Bunny uses native `skip_s3_checksum` and the AWS SDK's
`when_required` request checksum mode; optional trailer checksums otherwise break
multipart uploads of large Terraform state files. SigV4 signing, TLS and native
state locking remain enabled.

Storage zones are Standard S3 with no replication; delivery uses European CDN
routing. The state bucket has no public CDN; the private `my` application zone
requires account-scoped CDN tokens.
Completed packs use independent `public`, `premium` and `community` Storage/Pull
Zones. Public holds Mini and landing packs; Community starts empty. Premium holds
Serakki and requires tokens by default on both custom and generated Bunny hosts.
One edge rule permits their exact HTTPS `/catalog.json`, `/catalog/games.json`
URLs and reserved HTTPS `/catalog/*.avif` patterns without tokens. The `catalog/`
namespace owns public card projections and preview artwork; publishers use flat
SHA-256 AVIF names and never put
project content there. Bunny's wildcard is not a single-segment filename guard.
Project manifests and media paths remain protected. The anonymous
zones cannot read Premium's storage origin. Cloud Game already issues one-hour
project-directory tokens through [`createStorageGameDirectoryCatalogFx`](../src/game-catalog/fx/createStorageGameDirectoryCatalogFx.ts);
commercial license enforcement remains deferred; final-zero offers use Elements and paid offers use embedded Checkout, both with signed webhook refresh. Origin credentials
remain separate from CDN tokens. Terraform drops the old mixed `pack` zone and
its bindings, with no content migration or compatibility alias.

The root Start app publishes documents on `serakki.dev` (`dev.serakki.dev` in dev)
and its application assets on `cdn.serakki.dev` (`cdn.dev.serakki.dev` in dev).
`site` and `cdn` replace the former Hub/Game/Studio deployment units. Game content
stays in the independent Public/Premium/Community owners above.

The `site` Storage Zone serves actual prerendered documents first, then its emitted
`/_shell.html` through native `custom_404_file_path` and `rewrite_404_to_200` for
missing extensionless paths. Missing assets retain real 404 responses. The CDN
Storage Zone has no document fallback and enables CORS for JavaScript, CSS, fonts
and shared application media, including encoded audio
(`ogg`, `wav`, `mp3`, `m4a` and `flac`). Vite emits direct CDN asset URLs; no Node redirect
is involved in an asset request.

The site's priority-zero `desktop_protocols` Edge Rules return403 for the twelve
exact paths in [`storage.tf`](app/storage.tf): MCP and its status, desktop events,
CLI import, the six configured MCP OAuth endpoints, and the two MCP OAuth metadata
addresses. HTTP/HTTPS and both the public hostname and native Bunny alias are
covered. URL triggers ignore query strings; ordinary query values containing a
desktop URL cannot trigger this block. No path prefix or entire API/metadata
namespace is blocked. The cache-layer `BlockRequest` runs before origin access;
these rejected requests do not invoke Neon. Native backend guards still own
direct-origin rejection. See Bunny's [URL matching contract](https://bunny.net/docs/cdn/edge-rules/trigger-path).

Before Storage, the site's priority-one `start_server` Edge Rule forwards
`/_server`, `/api`, `/.well-known` (including descendants) and `/health`, with
query strings admitted on every root, to the technical Neon Function
origin using the native `OriginUrl` action and `%{Request.Path}` (including query).
It disables edge/browser caching, sets the technical origin Host and supplies the
public forwarded host/protocol. The site Pull Zone accepts POST and preserves
Set-Cookie. Dynamic failures return the Function response and cannot become a SPA
shell. Auth receives the same public origin through `SERAKKI_APP_ORIGIN`; the
technical `api.serakki.dev` hostname does not become a browser RPC interface.
Its creation depends on the desktop blocks, so the existing publication barrier
also waits for those rules. Auth verification, typed RPC, health, catalog refresh,
private file signing and other ordinary API requests keep their dynamic routing.

Bunny forwards HEAD to the origin as GET. Request-header actions run at the
proxy/origin layer, after that normalization; neither dynamic nor fixed method
headers preserved HEAD in the live signature proof. The cache-layer `file_head`
rule instead returns302 to same-origin `/api/my/stat`, preserving the full query.
That endpoint inherits the same live session and database budget and explicitly
issues a HEAD/stat grant for GET or HEAD. Native HEAD on `/api/my/files` remains
valid. There is no custom method override header. Auth has no public one-time
GET callback; product POST ServerFns own OTP verification.
See Bunny's [execution layers](https://bunny.net/docs/cdn/edge-rules/ordering) and
[origin request behavior](https://github.com/BunnyWay/documentation/blob/main/cdn/request-headers-to-origin.mdx).

The `/register` and `/login` entry paths are prerendered static documents, including
query variants; Bunny never forwards these page loads to Node.
OTP forms hydrate admitted email and return values; credentials stay in POST bodies.
Only code requests, verification and account operations invoke Node.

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
per license. Cloud Game uses that key to issue one-hour read grants for the
exact acquired project directory; path-based tokens survive relative image and
audio URL resolution. The browser receives canonical media URLs with a separate expiring directory grant. Its account-document media capability renews that grant on demand through the authenticated API; warm media loads and playback call Bunny directly. Public Hub
cards and immutable published packs retain their ordinary URLs.
Stripe owns purchase truth and native Feature attachments. SQL stores the
account-to-Customer association and current entitlement snapshot; ordinary reads
use SQL, while webhook/manual synchronization rereads Stripe and atomically replaces it.
The pinned [Bunny provider](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone.md)
already exposes the needed settings and sensitive key;
its [edge rule resource](https://github.com/BunnyWay/terraform-provider-bunnynet/blob/v0.19.1/docs/resources/pullzone_edgerule.md)
owns the public metadata/artwork exception.

Every channel publishes its strict `catalog.json` with its channel identity;
the sidecar contains no game list or mirrored filesystem index.
Browser builds receive the three base origins as the JSON
array `VITE_SERAKKI_CATALOG_URLS`; operator readers discover channel identity from the
sidecar, never host spelling. Browser readers use the published per-source snapshot. The local web build uses all three configured dev CDN origins. `argc preview-web`
starts only its prepared application and loads the deployed dev runtime configuration.

Terraform supplies `SERAKKI_CATALOG_STORAGE` only to the API runtime: a sensitive
JSON array pairing each channel URL with its own S3 endpoint, region, bucket and
read-only password. Separate `SERAKKI_CATALOG_PUBLICATION_STORAGE` write bindings
serve only explicit rate-limited catalogue publication and exclude private user storage.
The API lists current project directories and reads canonical
`<project>/pack.json` manifests through the native S3 SDK; it does not maintain a
second gameplay catalogue in SQL. Read-only storage keys permit discovery without
granting writes or issuing Premium delivery tokens. They stay in private state
and the application runtime, never public outputs, builds, local publication admission
or Portless. Preview loads them only in its application child.

## Public catalogue publication

The Hub fetches CDN `catalog/stripe.json` and each channel's
`catalog/games.json` with ordinary credential-free fetch. The latter is the
strict `PackCatalogSchema` card projection, not a full pack or access grant.
Premium has an exact public exception for this file and public covers; private
manifests and media remain protected. The existing root `catalog.json` remains
only channel metadata.

The complete Terraform deployment owns these game snapshots. Each channel's
read-only Script data source reads its actual current S3 packs after that channel's
managed discovery writes settle. Sources outside the compiler inputs, including
Community packs, remain part of discovery. The reader admits the configured channel
identity and strict DTO before writing a disposable `.out/game-catalog/<workspace>/`
artifact. The API artifact hash and the catalog implementation/schema revision
keep code changes in the generation inputs. JSON ordering is independent of host
locale and breaks equal titles by exact project ID.

All three read admissions precede any game-card S3 Sync write. Each fixed file
resource owns only its channel's `catalog/games.json` and exact body checksum.
Its native exact-URL purge has the existing failure-taint retry boundary; all three
purges precede application HTML publication. Generation, upload or purge failure
fails the deployment. An unchanged plan regenerates disposable files with identical
bytes and requests no uploads or purges; S3 Sync also repairs observed remote drift.
Catalog generation may defer until apply when its managed manifests change.

No manual post-deployment refresh is required. For pack changes made outside a
Terraform deployment, the explicit maintenance command remains available:

```sh
argc game-catalog-refresh dev
```

Use the intended workspace in place of `dev`. This command uses the initialized
backend and SOPS credentials, reads all source projections before any PUT, then
uploads directly and requests exact URL purges. A failure exits; rerun it. It does
not build or invoke Neon. The next deployment reconciles the same snapshots from
current storage; there is no queue, background refresh or rollback.

`POST /api/catalog/refresh` also publishes all three configured sources with a
fresh reader, without session or role admission. One fixed-key atomic UPSERT in
the existing pre-auth `auth.rate` table limits this endpoint to one global attempt
per five minutes across API instances; caller IP headers cannot create new budgets.
Excess attempts return429 with `Retry-After: 300` before Bunny I/O; unavailable
limit persistence returns503. Rejections do not extend the window; failures or
cancellation after admission consume it. The CLI does not spend this public budget.
The endpoint accepts no request-selected sources or credentials. The endpoint
returns `{ urls: [...] }` only after uploads settle, or a generic failure; rerun
on failure. It uses separate runtime-only zone write bindings and performs no
purge. The Bunny management key remains outside the API. Private user storage
is never part of this public index. Future publication flows can call the same
server operation after their own ownership admission.

Both snapshots have five-minute edge and one-minute browser freshness; API
refresh waits for this freshness rather than requesting a purge. A purge
invalidates CDN URLs, not an already open browser cache; Hub also retains its
existing five-minute document presentation cache until expiry or explicit retry.
Local web builds keep local application assets while reading the deployed dev
Stripe snapshot through explicit `VITE_SERAKKI_STRIPE_CATALOG_URL`; deployment
sets that URL to its own CDN. Private licenses keep the authenticated API transport.

## Private account data

Private purchase confirmations use the same `my` bucket under the server-owned
`contracts/<account-uuid>/<checkout-session>/` prefix, outside editable account
files. Draft JSON freezes the offer, exact paid checkbox text and canonical legal
documents before Checkout is exposed; successful shared purchase synchronization
publishes a self-contained `contract.html` and finally its hashed receipt. A retry
reuses those exact bytes. Profile/welcome list only completed receipts and renew
five-minute signed GET downloads after owner admission, independently of game
entitlement. No PUT/DELETE or account-wide contract CDN grant reaches the browser.
Support handles original-copy retrieval and justified retention/erasure under
[`SECURITY.md`](../SECURITY.md); deployment pruning never targets these objects.

`stripe.json`'s `checkout.consent` is always configured, including during the free
playtest. Terraform supplies the message and workspace Terms/EULA URLs as
`SERAKKI_CHECKOUT_POLICY`. The public offer exposes the same text for an initially unchecked checkbox on
our checkout page. A final-positive request must confirm that exact current text
before the server creates Stripe Checkout. The acknowledgment and its hash are
retained in Session metadata; zero Elements remain silent and omit this evidence.
Managed Payments rejects native `custom_text`, so neither it nor native
`consent_collection` is sent. Stripe/Link still owns its own payment terms.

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
HMAC-SHA256 directory grant for one hour using Effect Clock. The returned
`baseUrl` carries the directory token in its path, so ordinary relative file URLs
retain authentication. It grants reads, never storage credentials or writes.

Terraform supplies `SERAKKI_USER_DATA_ORIGIN`, sensitive `SERAKKI_USER_DATA_KEY`
and `SERAKKI_USER_DATA_STORAGE` directly to the Node Function. The last value is
server-only S3 connection JSON with `endpoint`, `region`, `bucket`, `accessKeyId`
and `secretAccessKey`. There is no new copied/SOPS credential. Local preview loads
these values from the dev Function runtime only after building; the frontend
build and shared preview proxy inherit no storage credentials or signing keys.

`POST /api/my/files` signs single operations or batches of at most 64 under the live account prefix. Its 128 KiB request body contains metadata only. [`isReusableUserFileRequestFn`](../src/user-data/fn/isReusableUserFileRequestFn.ts) limits one-hour grants to the five exact save slots per package, the exact shared `game/preferences.json` object, exact package-save listings, exact Studio `studio/projects/<directory>/project.json` objects, the exact catalog listing `studio/projects/` and exact per-project listings `studio/projects/<directory>/`. Reusable writes sign Content-Type when supplied but omit Content-Length; Game's local save/decoding limits retain their own owners. Studio media uploads receive uncached thirty-minute grants; other operations, including broader or nested inventory prefixes, receive uncached five-minute grants; per-operation uploads require exact signed lengths bounded to 32 MiB. Raw browser S3 transfers omit cookies and app headers. GET issues a read grant; native HEAD and the explicit stat route issue HEAD grants. Public file HEAD first follows the same-origin metadata redirect described above. The browser never receives zone credentials. Provider enforcement of signed Studio upload lengths still requires a live integration check.

The account-bound document-owned RemoteFileSystem reuses these exact Game and Studio S3 operation grants, with a bounded Effect cache and two-minute renewal margin against server-issued expiry. Operation, exact path, write Content-Type and listing continuation token retain exact identities. Transfer admission rechecks grant validity after signing and queueing. Every file transfer and listing still reaches Bunny without caching file bytes, listing results or timestamps, so checkpoint timestamps remain fresh. The first shared preference read acquires the exact `game/preferences.json` GET and JSON PUT grants together. The common preference owner then retains one confirmed snapshot for its host lifetime; field reads do not fetch it again. Serialized patches publish the complete JSON directly to Bunny after validation. The first current-save GET acquires all five exact slot PUT grants and the exact package inventory in the same signing batch, including checkpoints not yet due. Write-first entry retains the same warm-up. Ordinary warmed autosaves need no signing/admission request until a grant needs renewal. Cloud diagnostics and incident storage are no-op capabilities; documents create no diagnostic uploads, timers or reusable diagnostic grants. Expanded signing batches remain bounded to 64 operations. Unrelated files/operations, renewal and other application APIs may still invoke the Function. Blocking renewal or signing out does not revoke an already-issued grant before expiry; quotas and generic prefix write credentials are not implemented.

The account prefix owns user files under the local namespaces `game/saves`,
`game/preferences.json` and `studio/projects`. SQL retains account
access and request-admission metadata only. The pre-release deployment targets a
fresh database baseline, without compatibility readers or removal migrations.
The retired unscoped `private` application zone has no remaining runtime owner;
Terraform removes it when the operator applies the new configuration.

## Guided setup and deployment

Install the pinned tools and project dependencies with `mise install`. Its
postinstall hook runs `argc install`; see [setup details](../wiki/_internal/engineering/development.md).
The account, domain and DNS zone in `workspace.json` must already identify the intended
Bunny/Neon installation. The wizard prepares local tooling and the state backend;
it does not register a domain or change registrar nameservers.

The ordinary entrypoint works on a fresh checkout, including a new state backend:

```sh
argc deploy dev
```

Use `prod` for production. Both commands accept an explicitly configured workspace,
not a hardcoded dev/prod pair. To prepare the same prerequisites without deploying
application services or content, run `argc infra-init <workspace>`. Neither command
requires a prior Bunny CLI login, hand-edited secret file or separate bootstrap
commands. Both perform the same guided preparation:

1. Verify the pinned host provider bytes, installing or repairing them from
   verified release assets when needed. Reject a mismatched existing backend.
2. Prepare this workspace's private age identity. Existing workspace ciphertext
   with a missing local key requires restoration through hidden input; setup
   verifies the key against that ciphertext before saving it. A workspace without
   ciphertext generates its own missing identity even when sibling identities exist.
3. Read only `infra/secrets.<workspace>.enc.json` and request missing account keys:
   Bunny, Neon, full-access Resend, the Stripe server API key, and its publishable key.
   A new workspace starts with no credentials; setup never copies another
   workspace's values or falls back to a shared secret file.
   Read-only API checks reject invalid keys; HTTP 401/403 asks for a replacement.
   Network/service failures stop without treating a valid key as revoked.
   The final key-selection prompt also supports rotating a still-valid key.
   The publishable key is stored directly; it cannot authenticate management API probes.
4. Find or create the shared private S3 state zone, atomically record its nonsecret
   numeric `zone_id` in `infra/backend.json`, and save the fetched S3 credentials
   only in this workspace's SOPS file. A missing/different previously bound zone,
   or an initialized backend without its binding, requires recovery: initialization
   never substitutes an empty backend.
5. Initialize the bootstrap backend and run its Terraform apply in `default`,
   admitting the state zone and configured existing DNS zone. Then initialize
   the application backend and create/select the requested workspace.

Accepted keys are encrypted, checked and atomically saved individually; interrupted
setup can resume without recopying them. Before saving a replacement Bunny key,
setup checks that it still admits the original bound state-zone identity; a valid
key for another account cannot overwrite the stored working key. Repeated setup reuses the existing identity,
state zone and workspace. Unchanged keys/S3 credentials do not rewrite ciphertext.
Rotations and writes affect only the selected workspace's secret file. All keys,
including Bunny, Neon and Resend, are requested independently for a new workspace;
the operator may intentionally supply the same account key. Each workspace's
Bunny key must admit the shared state zone before setup can continue.
All Terraform changes retain the normal interactive plan review; no auto-approve
is added. The state-zone creation response and S3 credentials are never printed.
Creating that zone through Bunny CLI is the sole resource-creation exception:
Terraform needs its remote backend before it can manage the imported zone.

To add `beta`, first add a complete `beta` object to `infra/workspace.json`: deployment
prefix/domain, DNS names/zone, regions, Neon organization, mail and Auth settings.
Choose distinct application hostnames for the new workspace. Commands require a
safe lowercase workspace name present in that file and reject Terraform's reserved
`default` workspace. Unknown names fail before secrets or cloud access and list
the available configured workspaces. Then run `argc deploy beta`, or `argc infra-init beta` to stop
after preparation. The guide requests beta's keys, creates its encrypted file and
initializes/selects its Terraform workspace. Configuration and credentials are
never inferred or cloned from dev/prod; the existing state bucket remains shared.

After the fresh desktop installer build and setup, `deploy` performs two application Terraform apply phases:

1. Register/reconcile `resend_domain.mail` and `resend_api_key.auth` through a
   targeted apply. Resend owns the number and selector names of its returned DNS
   records; this phase makes the complete set available for the full plan.
2. Apply the complete application graph, including every returned mail DNS record,
   verification, storage/CDN, Auth, API, Stripe products and publication.

The preparatory apply also runs on repeated deployment, allowing Resend DNS drift
and changed settings to reach the next full plan. It prepares no application/game
build and publishes no DNS. `infra-init` performs neither application apply phase.
The full graph runs one credential-free compiler during plan, using explicit
origins, mode and source projects. The compiler builds each configured game once,
prepares the website, compiles Start/migration and returns admitted original-file
inventories as public JSON. HCL owns placement and all application deployment
ordering; the wrapper contains no mail/DNS publication API calls.

Stable output/configuration and no remote drift produce no deployment writes or
purges, although setup checks and Terraform plans repeat. There is no destroy
command, auto-approve or `prevent_destroy` policy: inspect each Terraform plan,
including deliberate deletions, before confirming it.

`argc infra-plan <workspace>` remains read-only with respect to cloud resources.
It requires an initialized workspace, a Stripe key and prepared `.out/release/`
installers, compiles the full graph and saves an ignored private plan/DOT graph under `.out/terraform/`.
The first full plan needs Resend registration from `deploy`; it does not silently
apply mail resources. Applying a saved plan does not rebuild and requires its
artifacts to remain unchanged; do not overwrite the shared web output before apply.

The API's `DATABASE_URL` comes from Neon; private S3 credentials and the persistent
workspace signing secret reach only the API. Self-hosted Better Auth enables account entry;
its verified identity selects the user's isolated storage prefix.
Auth mail name and exact additional trusted origins come from `auth.name` and
`auth.origins` in workspace configuration. Dev explicitly admits
`https://serakki.localhost:1355`; prod admits no additional origins. The API uses
its canonical site origin. Local preview loads dev credentials and runs its own
Auth endpoints on the local HTTPS origin, using the same dev database.

Each workspace's SOPS file stores its own `STRIPE_API_KEY`, passed directly to the
provider and the server runtime only for that workspace. The supplied key determines the Stripe account
and mode; workspace names do not assign sandbox/live meaning to that key. The
wizard checks API access, not account ownership or a key prefix. A
restricted key needs Product read/write for Terraform and Checkout Session (including line-item),
PaymentIntent, Charge and Dispute reads for the runtime; the operator chooses the key. Inherited Stripe overrides are cleared before loading SOPS.
That file's `STRIPE_PUBLIC_KEY` stores the supplied publishable key for Checkout.
Setup preserves it when any other key changes and supports separate rotation through
`stripe-public`. The selected workspace passes it as `TF_VAR_stripe_public` to the
Function runtime. Only the account-bound Checkout response sends it to the browser;
public catalogues and compiler environments receive neither key. Setup never infers either key from workspace names or deletes
other saved entries. Each workspace has separate product IDs and Customer bindings.
Builds and publication admission receive no Stripe credentials. Web preview reads
the deployed dev Function private key into its server child; the shared proxy and browser
receive no private keys. Terraform passes the selected SOPS key through sensitive `var.stripe`
to the Function environment; it never enters compiler inputs.

[`stripe.json`](stripe.json) feeds the existing `stripe_product.license` resources
directly. Product keys are stable license identities; `metadata.license` must match
the key and `metadata.type` declares `public` or `premium`. Mini is public; Serakki
is premium and includes Studio under the same license. Terraform owns
`metadata.environment` and always supplies its workspace. `metadata.kind`
distinguishes `application` from additional `serapack` content; both declare their
exact base content identity in `metadata.pack`. Names, descriptions and `active`
use Stripe's native Product fields. [Product scope](../PRODUCT.md) defines both editions.
Playtest, Early Access and release apply to the whole product; individual Products
have no release stage. Availability follows active Products and explicit prices.
Every Product explicitly declares one `price` in integer euro cents. EUR is
implicit: `2400` means €24.00, `0` means free and `null` means no offer. Both Mini
and Serakki declare `price: 0` during playtest. Missing, string, negative and
fractional amounts fail admission. `stripe_price.license["<license>"]` creates one
native EUR Price per non-null offer and binds it to that Product. Immutable amount
changes create the new Price before archiving the old one. The `stripe_prices`
output exposes applied IDs by license. No old configuration shape is accepted.

Each Product also declares a `discounts` map keyed by stable promotion names and
one selected `discount` key, or `null` for regular pricing. Serakki prepares
`early-access` at 25% for later use. During playtest,
Serakki has `discount: null` and `price: 0`, just like Mini. At the paid
transition, its `price` will be changed to 2400 euro cents and a promotion selected,
yielding €18. `stripe_coupon.license["<license>/<discount>"]` prepares each native
Coupon with exact Product scope and no global redemption cap. Prepared Coupons retain
their identity when the selector changes. The `stripe_discounts` output exposes
their applied IDs. Undefined selectors and malformed percentages fail admission.
The declarations feed Stripe resources, not the browser. After those resources
settle, [`app/catalog.tf`](app/catalog.tf) automatically assembles active public
Product DTOs, including one `price` object with the applied EUR Price ID and
regular amount (or `price: null`), and
only the selected applied Coupon's ID/name/percentage (or `discount: null`), and
publishes CDN `catalog/stripe.json` through a separate S3 Sync resource and exact
purge, before frontend HTML. Its disposable `.out/stripe/<workspace>/stripe.json`
is generated from applied Product, Price and Coupon attributes without passing Stripe credentials into the
web compiler. Personal entitlements read SQL; the
[Stripe owner](../src/stripe/README.md) reconciles complete current purchase evidence. Checkout creation uses
the selected server-trusted Product, Price and automatic Coupon for both free and
paid offers. The amount after that Coupon selects the zero or paid flow;
callers cannot supply a Customer, Price or Coupon. Terraform supplies the same
applied catalogue to the Function as `SERAKKI_STRIPE_OFFERS` independently of CDN
freshness. `stripe_webhook_endpoint.licenses` owns the workspace API URL,
`2026-09-30.endive` version and Checkout settlement, refund and dispute events. Its
sensitive secret enters only `STRIPE_WEBHOOK_SECRET` in the Function runtime.
The route verifies raw-body HMAC before selecting an existing Customer, then runs
the shared locked refresh. It acknowledges after commit and returns 503 on failure.
SQL stores current `product(user, customer, id, code)` parents and
`entitlement(user, customer, product, feature)` grants from `0004-entitlement`.
Composite FKs enforce exact account/Customer and parent identities; state, history
and timestamps are absent. The rewritten
pre-release baseline requires resetting old dev schemas; no compatibility or data
backfill is supplied. Final-zero Checkout disables Managed Payments and automatic
tax and invoice creation; paid embedded Checkout keeps Managed Payments enabled
and leaves its required invoice creation under Stripe's control. Both select
Price/Coupon only from applied server offers. No SQL product
catalogue is stored.

`stripe_entitlements_feature.access` declares native Feature lookup keys and
`stripe_product_feature.access` attaches them to applied Products. Mini has `mini`,
`serapack-mini` and `desktop-mini`; Serakki has `serakki`, `serapack-serakki`,
`mini`, `serapack-mini`, `studio` and `desktop-serakki`, including Mini play. Each
desktop grant covers only its own edition. Attachments settle before
Function deployment. Native Active Entitlements require subscriptions and are not
used: one-time purchase evidence and Product Features determine our local rows.
Changes to assignments take effect on the next webhook/manual synchronization.

Both application Products declare `tax_code: txcd_10201000`, the native category
for downloaded games with permanent rights. This satisfies Managed Payments
product eligibility without overriding the account policy in Checkout. The tax
code stays out of the public catalogue DTO.

### Managed Payments market restriction

Workspace `radar: { seller: "CZ", live: false }` opts dev and prod into the reviewed
Czech seller policy. Prod SOPS credentials select the independent **Serakki Playtest**
sandbox (`acct_1UU9btGgAVur61cX`). Preparing its Radar resources does not deploy the
application; the runtime connects to this sandbox when prod is deployed for playtest.
At commercial launch, review the live-account credentials, mode and manual Radar
rule separately ([#886](https://github.com/marek-hanzal/serakki/issues/886)).
Verify the actual credential account/mode before applying; a list postcondition
also checks its reported mode, but is not a credential isolation mechanism.

Every normal plan reads the public [Managed Payments tax coverage Markdown](https://docs.stripe.com/payments/managed-payments/tax-compliance.md)
through the existing Script provider, without credentials or a cached fallback.
[`readStripeTaxCountriesFn`](../src/stripe/fn/readStripeTaxCountriesFn.ts) extracts
the published country bullets. Country membership may change
automatically; changed document prose or headings, malformed/duplicate lists, missing CZ or
HTTP/transport failures or the reader's 20-second timeout stop the plan for review;
the Script provider also enforces a 30-second process deadline.
The prose digest pins the reviewed domestic
CZ coverage and conditional Serbia note, not the country list. Serbia is excluded
until its seller VAT condition is explicitly resolved. Other seller countries need
their own reviewed policy before admission.

Terraform maintains the `country` list `@serakki_tax_countries` and its individual
items. Only successful apply changes Radar; saved plans retain their read snapshot,
and a failed refresh leaves the previously applied restriction in force. This is
plan/apply freshness, not a scheduled feed. Never manually edit this managed list.
An errored saved plan cannot be applied. A failed refresh does not invalidate an
earlier successful saved plan, which does not re-fetch at apply; prepare a new plan
when current coverage is required.

The pinned Stripe provider/API cannot configure custom rules. In the matching
sandbox Dashboard create a **Block** rule at 100%:
`is_missing(:billing_address_country:) OR NOT (:billing_address_country: IN @serakki_tax_countries)`.
Review enabled Allow rules first: Allow takes precedence over Block, so an Allow
exemption must not bypass this tax policy. Preserve the rule alias while refreshing
membership. Re-verify this manual rule and its precedence at commercial cutover.
The same applied native items publish the public/server offer `countries` field.
The application admits the selected paid billing country locally before opening
Checkout and forwards it as a Customer prefill. No second maintained list or
request-time Radar lookup is used. Missing market configuration blocks new paid
checkout; free claims remain available. This precheck does not replace the final
Radar rule because the billing address remains editable inside Stripe.
Billing country is the final Checkout-declared country, not a verified physical
location; VPN/IP, card-issuer country and Bunny/Neon geolocation do not own this
decision. Test actual paid Managed Payments Checkout, including a country change
within the same Session. Radar does not gate a zero-cost claim or revoke prior rights.

Keep sold product identities in the declarations and set `active` to `false` when
retiring an offer; removing a key asks Terraform to delete its resource. New prices
and offers can add history over time. Named native Coupons express temporary
discounts on the same Product. Product metadata is mutable, so future fulfillment must
retain the purchased terms rather than reinterpret an old purchase from today's
metadata. Do not recycle a sold identity for different license rights.

## Provider installation and pin changes

Static publication manifests use checkout-relative `source` paths. Every S3 Sync
alias receives the compiler checkout root as provider `source_directory`; this
machine-local root stays outside resource state. Identical file inventories from
different checkouts therefore preserve publication state and purge triggers.
The compiler admits only artifacts inside that root, and S3 Sync checks each
resolved file's expected SHA-256 before any write. API archives and migration
runners retain their own absolute invocation paths; this boundary does not make
the entire Terraform graph independent of local paths.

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
the next `argc deploy <workspace>` prepares the updated provider/backend setup automatically;
`argc infra-init <workspace>` can perform that preparation separately.
`infra-lock` selects exact constraints directly through `terraform providers lock`
in isolated roots, without backend initialization or provider execution. A changed
exact version replaces only that provider's lock entry. Native Terraform verifies
the installed host; custom lock entries also include macOS amd64/arm64 and Linux
amd64 hashes derived from the pinned executable SHA and canonical mirror filename.
The mirror contains exactly that single file, so these are Terraform's normal
package hashes without downloading other platforms. Existing valid hashes remain.
Registry providers retain the explicit platform lists in the command. Existing
six-platform manifest/lock metadata does not require 18 local binaries.

The Neon fork owns Functions and custom domains; Better Auth runs in the application API.
There is no CLI/local-exec infrastructure fallback. The Resend fork owns typed
sending/receiving settings, complete returned DNS and bounded verification.
Script `0.2.0` provides public JSON from a plan-time compiler data source and preserves apply-time migration invocation. Its release ZIP and raw executable are both SHA-256 checked before installation; consumers need no provider checkout or Go.
S3 Sync `0.1.3` owns file-set diff, AWS SDK transport/retries, acknowledged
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
Only success admits `p=reject` DMARC and API deployment with the generated
domain-restricted sending key. Account keys stay in SOPS; generated keys remain
sensitive in private state. A propagation timeout can be retried without replacing
the domain or key.

Better Auth runs inside the existing API. The `auth` schema and UUID identities
come from one native options definition used by both runtime and migrator. A
connection-bound advisory lock covers native Auth schema planning/migration and
then the ordered Kysely application migrations. Runtime never performs DDL. The
migration program receives only `DATABASE_URL`; Auth secrets and mail delivery
are not required to derive its schema.

Our product ServerFns own OTP requests, verification, Terms and account completion.
No raw Better Auth endpoint is published. Six-digit codes are hashed, single-use,
expire after 15 minutes and allow three wrong attempts. The native Admin plugin
owns `root`/`user` roles and bans. Signed session cookies cache verified identity
for five minutes; the next PostgreSQL check renews an unexpired session and its
cookie to seven days from that request. Cache hits skip renewal. Protected
admission checks the live ban in its SQL budget statement. Sign-out durably revokes the exact session
before clearing cookies. Existing S3/CDN grants keep their independent expiry.
A database email budget permits five send attempts per 15-minute window without
extending the window on rejection.

Workspace `auth.limit` sets the soft maximum of verified native Auth accounts (initially 250), passed only to the API as `SERAKKI_REGISTRATION_LIMIT`. Existing verified/admin accounts count even before Welcome or after mail failure; actual deletion frees capacity. Raising the limit and deploying reopens registration. Missing/invalid limits stop new admissions without blocking already verified accounts. The public estimate caches for 30 minutes per API process; fresh registration admission accepts possible concurrent overshoot. Local `dev-web`/`preview-web` read the same `dev.auth.limit` from the current workspace file so source preview works before deploying a changed setting.

The API mints codes with Better Auth's server-only API and directly awaits the
existing four-second Resend transport. The plugin's public send operation is not
used because it catches delivery errors. One fresh UUID identifies a logical mail
and remains stable only through its transport retries. OTP, addresses and session
tokens do not enter provider headers or ordinary logs. Login keeps unknown emails
neutral; technical delivery failures remain unavailable. Registration preserves
its completed-account outcome. There is no mail queue or delivery-status webhook.

The preparatory Terraform phase in `deploy` reconciles changed domain settings,
Console-side drift and domain replacement before the complete plan/apply.
Unchanged domains produce no mail-registration writes.

To import an existing DNS record into Terraform state, use `argc infra-dns-import
<workspace> <exact resource address> <record ID>`; it passes Bunny's native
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

The repository compiler admits original `application`, `website`, `public`, `premium` and `community` file inventories, including exact hashes, pack identities, media lengths and cleanup prefixes. HCL partitions application documents/assets and merges the separately admitted website pack into Public. It uses original file paths without a second staging copy or `deployment.json`. Terraform owns assets → current channel/pack metadata → game-card artifacts/uploads/purges → frontend HTML → remaining native Bunny purge actions → cleanup. Failed prerequisites block every later publication step.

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
bypass token authentication. Site documents and fixed-name CDN files retain
300/60-second defaults. CDN `/assets/` is reserved for flat content-hashed bundler
files: publication rejects other names before writes. A native rule gives successful
asset responses one-year edge/browser caching and `immutable`; errors retain the
short defaults and edge error caching stays disabled. The private `my` zone instead
requires tokens and uses `no-store` throughout.

Site document publication retains a full Site purge, including cached SPA fallback
paths. CDN publication reconciles hashed assets separately from fixed-name files;
only the latter resource requests exact URL purges for its mutable group. New chunk
URLs need no purge, and the CDN zone is never purged wholesale. Mutable channel
resources request the current `catalog.json`/`pack.json` URL purges. An unchanged
apply requests none; mutable remote drift repairs also request invalidation. Native
Bunny URL purges are asynchronous: Terraform waits for acceptance, not global CDN
propagation. A rejected action taints its trigger and blocks cleanup; the next apply
retries even with the same build output. Hashed application and pack caches remain intact.
Their URL bodies are write-once: S3 Sync can restore external origin damage, but
ordinary deployment cannot invalidate an incorrect immutable copy already cached
in a browser.

After purge acceptance, a separate S3 Sync prune resource for each published
project deletes only flat lowercase 64-hex `.avif`/`.ogg` filenames absent from
its current keep set. Arbitrary files, nested keys, other projects and old frontend
bundles are preserved. No pack snapshots are retained; older clients may require
a refresh. Failed cleanup is retryable through the same Terraform graph.

Publication is coordinated across hosts, not atomic. Cloud Game reads trusted current S3 packs; Hub reads deployment-published public card snapshots; PostgreSQL contains no game catalog, storage index or publication state. There is no `publication.json`, compiled API game list, readiness receipt or activation endpoint. Hub selection supplies the exact project identity for cloud entry; no runtime default is configured. Full Game admission verifies schema, writer, exact identity and actual pack hash; source ambiguity fails explicitly. Native installed games, private authoring projects and user persistence retain their independent owners.

## Credentials, state and recovery

SOPS encrypts each `infra/secrets.<workspace>.enc.json` using the public recipient
derived from that workspace's private age identity and passed explicitly through
`--age`. Its own SOPS metadata retains that recipient; encryption never falls
back to a shared recipient or another workspace's identity. Every file owns the
full Bunny/Neon/Resend/Stripe API and Stripe
publishable key set, plus credentials for the shared S3 backend. `dev`, `prod` and
additional configured workspaces never read each other's secret files. There is
no shared `secrets.enc.json` fallback. The shared backend's numeric zone identity
belongs in `infra/backend.json`, not in credentials or a `TF_VAR_state_zone_id` entry.
Each private age identity defaults to
`${XDG_CONFIG_HOME:-$HOME/.config}/sops/age/serakki.<workspace>.agekey`; an explicit
`SOPS_AGE_KEY_FILE` must use an absolute path outside the repository.
Back up each key privately. An operator may explicitly point multiple workspaces
at the same key, but the default paths and key admission remain independent.
Guided setup restores a missing identity for existing workspace ciphertext through
hidden input and verifies decryption before saving. It never generates a replacement
over that ciphertext. A workspace without ciphertext generates its own missing
identity; sibling secret files or keys do not change this decision. Commit only ciphertext,
never private identities. Guided `infra-init`/`deploy` support API-key rotation
without a file editor.
`argc infra-secrets-edit <workspace>` remains an advanced direct SOPS editor for
that workspace's file; SOPS owns its temporary decrypted file through
`SOPS_EDITOR`/`EDITOR`.

Keys flow through pipes/process environments, not arguments, plaintext tfvars,
dotenv or logs. S3 application passwords are generated into sensitive state, not
copied into SOPS. The stable generated `SERAKKI_AUTH_SECRET` signs native Auth sessions. Database,
OAuth, session and storage secrets never belong in frontend builds. The Bunny CLI
receives the explicitly admitted SOPS account key for state-zone operations,
so no stored CLI profile is required.

Commands require an explicit, safe lowercase workspace configured in `workspace.json`;
guided init/deploy create missing workspaces. Preview remains explicitly dev-only
and loads only `infra/secrets.dev.enc.json`.
Backend admission checks bucket, key, region, S3 endpoint and workspace prefix.
Inherited AWS settings, Terraform debug logging and injected CLI flags are cleared
before credentials load. State keys are `bootstrap/terraform.tfstate` and
`workspaces/<workspace>/app/terraform.tfstate`; workspaces separate application
ownership, not account permissions. Each secret file carries its admitted backend
credentials; all states still share one bucket, and its credentials do not enforce
workspace isolation. Never treat Terraform workspaces as an account security boundary.

Run only one Terraform operation at a time across all checkouts/machines.
`use_lockfile = true` detects an existing lock, but Bunny conditional writes do
not provide a reliable distributed mutex. For an interrupted operation, first
verify it has stopped, then use `argc infra-unlock <workspace> <lock UUID>` with
the exact diagnostic UUID and Terraform's interactive prompt.

State contains passwords even when marked sensitive. SOPS protects its credential
file, not remote state. Bunny S3 has no object versioning or S3 SSE/SSE-C; keep
protected recovery snapshots outside Git. State, backend metadata, plans, private
keys and encrypted temporary files remain ignored. For certificate propagation
failures, inspect public DNS and retry plan/apply; hostname/certificate changes
remain Terraform-owned.

## Cloud request timings

Neon captures stdout JSON records with `message.event = cloud.operation`.
[`measureCloudOperationFx`](../src/application-backend/fx/measureCloudOperationFx.ts)
uses Effect's monotonic elapsed time, preserves success/failure/interruption and
keeps logging failures outside the operation result. `requestId` is generated by
the server and carried through native Start context, not trusted client headers.
Log records contain operation, `elapsedMs`, outcome, environment where configured,
Auth provider on Auth operations, and HTTP method/route group/status where relevant.
No request query, private file path, cookie, email, Customer ID, result or error body
is emitted. Ambient log annotations are excluded too.

`http.response` covers body admission through creation of the handler's Response.
It does not drain SSR/media streams, measure client transfer, or include Bunny and
Neon scheduling before the handler starts. Platform capacity rejections before
invocation cannot appear in these app logs. `auth.session` covers live identity
verification; `database.request-budget` measures the separate SQL admission.
`database.stripe-customer` measures the account's SQL Customer lookup separately.
Public product and Hub pack snapshots are CDN reads and produce no Neon
invocation or Auth/SQL admission. `database.entitlements` measures the SQL snapshot read. `stripe.entitlement-sync`
and `stripe.customer` include their complete live provider operation, including pagination or existing Customer
retry/settlement.
`stripe.http` covers each Stripe GET through JSON-body settlement; its route is a
fixed endpoint class without resource IDs or query values. Count these records to
see how many external requests a provider operation makes.
`mail.send` measures the Resend delivery call inside Auth operations.
`bunny.catalog`, `bunny.catalog-source` and `bunny.pack` cover storage discovery;
`bunny.listing` measures the complete cached directory lookup or refresh;
successful listings are retained for one hour per configured source and API
process. Failures and interruption are not retained. `bunny.s3.list` measures each
native SDK listing page on a refresh; a settled cache hit makes no listing call.
`bunny.s3.catalog` and
`bunny.s3.pack` include GET plus the complete bounded body read, while
`bunny.pack-decode` covers local JSON decoding, compatibility/identity checks and
hashing of content validated before publication. Storage reads do not repeat full
game validation. Channel metadata and pack manifests are fetched on every
discovery, including directory-cache hits. This cache saves S3 listing calls and
time inside Game invocations; those requests still perform live Auth and SQL
admission. Deployment and operator snapshot generation run outside Neon.
`bunny.s3-sign` and `bunny.cdn-sign` measure local grant creation, never file transfer.
Auth and database operation timings include connection acquisition as well as SQL;
they do not separate pool wait, connection setup and query execution.
Nested/concurrent durations are not additive request time.

Use the existing Neon Console Functions logs or the authenticated Neon CLI:

```sh
neon logs query --project-id <project-id> --branch <branch> --source function --body-contains cloud.operation --since 1h --limit 1000 --output json
```

For a complete sample, follow `next_cursor` while retaining the same fixed time
window and filters. Group by operation and environment, retain failures separately,
and compare count/p50/p95/max in a recorded deployment window with its actual Auth
provider. Do not pair native `invoke begin`/`invoke end` lines by adjacency: current
platform logs do not guarantee a request identity under concurrent traffic.
Historical Product lookups during ownership reads still emit `stripe.http`;
public catalogue browsing does not. Logs use Neon's existing retention,
without another telemetry service or deployment artifact.

## Formatting and development verification

`argc format` includes Terraform formatting; file/directory filters retain their
scope. `argc infra-plan <workspace>` prepares the reviewable infrastructure and
publication plan. The dev deployment owns verification of actual provider, TLS,
CDN, self-hosted Auth and application behavior. Repository tooling has no permanent
test suites; validate changes through the actual commands under the
[testing contract](../wiki/_internal/engineering/testing.md).
