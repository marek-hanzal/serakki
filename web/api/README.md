# Serakki API

`src/main.ts` exports a Hono Fetch handler for Neon Functions (Node.js 24).
`/health` returns `{ "status": "ok" }` without database credentials or queries.
`argc web-target-build dev|prod|local api` bundles one standalone `index.mjs`;
no local listener or `node_modules` upload is required by the Function.

[Infrastructure](../../infra/README.md) installs the exact release pinned by
[`infra/provider/neon.json`](../../infra/provider/neon.json). The fork owns
Function deployment, managed Better Auth and custom-domain registration. Its
computed CNAME feeds Bunny DNS in Terraform. `argc web-build` also writes a
deterministic `api.zip`; code/hash and env changes deploy in place. There is no
CLI infrastructure fallback.

Product data routes require a verified, unexpired managed-Auth session whose
user/session IDs agree. Every request revalidates the session at Neon with
`disableCookieCache=true`, including stateless client open/close. Missing/revoked
sessions return 401; unavailable Auth returns 503 before product capabilities
are acquired. Authenticated users still share persisted data; roles, licenses
and tenancy do not authorize operations yet. Health, account entry and the existing
Editor media redirect remain public alongside Public/Community pack assets.
Premium uses an isolated token-protected CDN zone; license enforcement and token
issuance are not implemented yet. Authenticated `GET /api/licenses` reads only the
verified caller's assignments from PostgreSQL, including future and expired windows.
It returns exact license codes and nullable ISO `from`/`to`, with no-store responses.
My uses these for display; the shared license reader/status policy also supplies
active-license queries, without adding an authorization gate or accepting a caller ID.
`/api/registration` is a separate managed-Auth entry before product capabilities:
POST requests an email link after email/Terms validation, GET `/callback` exchanges
the Neon verifier, and POST `/complete` verifies the live session and assigns
only the caller's fixed `user` role. A signed, email-bound acceptance receipt
carries the accepted Terms version and original server time from the email request
through the callback. Completion atomically inserts `user_terms(user, version, at)`
and the role; a retry retains the original time and an invalid receipt grants nothing.
Callback destinations are configured origins;
POSTs require the exact My Origin. Clients cannot supply an account ID or role.
Only a verified, unexpired session whose user/session IDs agree can complete;
retries retain existing roles and never grant licenses. SDK-owned session cookies
stay host-only on the API; no Auth token reaches the browser JSON response.
`/api/auth/login` sends a native managed magic link only for an existing account;
unknown addresses receive the same acknowledgement. `/callback` uses the SDK
verifier exchange and returns only to an exact configured product origin/root,
retaining its query and hash. `/session` exposes only user ID/email, and `/logout`
revokes the managed session and forwards cookie deletions. Login never assigns
roles or licenses. The API sends no-store, no-referrer, nosniff and anti-framing
headers. Mutations require an exact product Origin; registration/login require My.
Hono composes canonical root `src/` HTTP and domain owners. PostgreSQL
stores Editor projects, Notes, resource locations, opaque save slots, scalar
preferences, the latest incident, and active publication metadata. Connection
resources may be reused; no process owns a cached project, save or client session.
Kysely supplies typed queries over the PostgreSQL Pool. Versioned
[`SQL migrations`](../../src/database-migration/README.md) run during Terraform
deployment before the Function. Neither capability construction nor HTTP
requests execute DDL or migrations; an unmigrated database rejects data operations.
Health checks and stateless `/api/client/open`/`close` remain database-free.

[`requestHostedLoginFx`](../../src/authentication/fx/requestHostedLoginFx.ts) owns
existing-account admission and managed login dispatch.
[`requestHostedRegistrationFx`](../../src/registration/fx/requestHostedRegistrationFx.ts)
owns current-Terms admission, receipt issuance and registration dispatch;
[`completeHostedRegistrationFx`](../../src/registration/fx/completeHostedRegistrationFx.ts)
owns live-session/receipt admission and atomic Terms/default-role settlement.
HTTP maps their typed results and cookies. Preference persistence lives in
[`createPostgresPreferencesFx`](../../src/application-settings/fx/createPostgresPreferencesFx.ts),
using the same domain sound/cheat capabilities as native persistence. The separate
backend accent/launcher contracts retain their read/write and error semantics.
[`writePostgresGameIncidentFx`](../../src/game-incident/fx/writePostgresGameIncidentFx.ts)
owns the latest incident row and opaque save bytes.

Project mutations reuse canonical repository operations on a detached transaction
snapshot and commit through the database-owned write boundary. Revision conflicts,
Note timestamps, reference checks, deletion reconciliation and identity renames
retain their existing semantics. Save bytes remain opaque. A package lock orders
all save operations; savepoints preserve successful slots when a later checkpoint
fails. Exact IDs are JSON-encoded database keys, and authored payloads are JSON
text, preserving NUL and unpaired UTF-16 without PostgreSQL JSONB normalization.
Versioned resource URLs have an indexed read projection maintained in that same
project transaction. Redirects read one URL row; ordinary Item and Note edits
do not rewrite unchanged URL projections.
Project catalog listing reads only stored descriptors, without loading project
config, Notes or resource inventories.

The build embeds the validated wire publication from `SERAKKI_WEB_PUBLICATION`
and its SHA-256 of the exact file bytes. A newly deployed bundle is only a
candidate. `/api/games/list` and `/read` always read the active database
publication; before first activation the catalog is empty. Deploy no longer calls the activation endpoint. The retained authenticated
`POST /api/publication/activate` with `{ "hash": "<candidate SHA-256>" }` verifies
`SERAKKI_PUBLIC_ORIGIN/publication-receipts/<hash>.json` using a bounded metadata
GET, then atomically replaces the active catalog and game projections. Activation
never creates or updates Editor projects. Missing receipts return 424; another
candidate hash returns 409. Deploy still does not call this endpoint.
The existing Game catalog listing reads only persisted descriptors, and loading a game reads its
immutable Pack manifest through the shared hash/project-checked reader. Database
game rows retain descriptors and manifest URLs, without a second mutable config
copy. Activation publishes those projections atomically with the canonical
completed-game publication.

`GET /api/catalog?url=<CDN-root>` is a separate live discovery boundary, after
verified session admission and before PostgreSQL-backed product acquisition.
[`pack-catalog`](../../src/pack-catalog/README.md) binds exact configured CDN roots
to native S3 clients with read-only keys. It reads the channel sidecar, paginates
actual root folders and derives cards from current full `pack.json` manifests;
there is no persisted game index, SQL mirror or activation. Unknown roots return
400 before storage I/O; storage/admission failures return 503. Discovery grants
no gameplay access and never reads/proxies media bodies.
The incoming Request signal reaches the catalog Effect through the root managed
runtime and aborts S3 discovery. Already accepted PostgreSQL transactions retain
their explicit uninterruptible settlement boundary.

Published media URLs point directly to project-scoped Pack CDN assets. `/api/media/editor`
checks the exact resource/version and redirects to its CDN URL or a presigned
private S3 GET. Creating a fresh project publishes only its tiny canonical
placeholder Hero through S3 with one attempt and a ten-second abort timeout.
[`createS3ProjectResourceStorageFx`](../../src/project-authoring/fx/createS3ProjectResourceStorageFx.ts)
owns hashed object addressing, upload cancellation and delivery signing against
the injected Effect clock. Hono only resolves the admitted location and redirects.
User media import/replacement, native directory
registration, Build, MCP and optimization are unavailable in this hosted
composition. Node never proxies user media or performs image/audio conversion.

Runtime configuration is `DATABASE_URL` plus `SERAKKI_MY_ORIGIN`,
`SERAKKI_GAME_ORIGIN`, `SERAKKI_STUDIO_ORIGIN`, `SERAKKI_PUBLIC_ORIGIN` and
`S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
Terraform also prepares `SERAKKI_PREMIUM_ORIGIN`, `SERAKKI_COMMUNITY_ORIGIN` and
server-only `SERAKKI_PREMIUM_KEY`, taken directly from the environment's Premium
Pull Zone. Docker preview forwards the same runtime configuration only to its API.
Live discovery additionally consumes server-only `SERAKKI_CATALOG_STORAGE`, a
sensitive JSON array of `{ url, endpoint, region, bucket, key }` with independent
read-only keys for all three channels. Channel identity comes from storage metadata,
not these bindings. Token issuance remains future work;
[`../README.md`](../README.md) owns the exact license/project-prefix contract.
Registration additionally uses `NEON_AUTH_BASE_URL`, the canonical
`SERAKKI_API_ORIGIN` and server-only `SERAKKI_AUTH_SECRET` (at least 32 characters)
for the official `@neondatabase/auth/server` toolkit. Terraform provisions the
per-environment cookie secret and passes it to the Function; explicit cloud
preview passes it only to the API process. An unconfigured local API returns 503
for Auth, registration and product data while retaining health and public media
delivery. There is no local authentication bypass.
CORS permits only the three configured product origins and credentialed GET/POST
requests, with explicit preflight headers; foreign and null origins are rejected.
Host-only Secure/HttpOnly, SameSite=Lax cookies remain on the API origin.
The pinned native SDK owns proxying, verifier exchange and cookies.
[`SDK patch`](../../patches/@neondatabase+auth+0.6.0-beta.patch) only propagates
request cancellation, bounds its main fetch/body to ten seconds and 64 KiB,
and settles discarded wire bodies. Its separate cookie-cache lookup retains
the SDK's three-second timeout. `argc install` applies the patch through
postinstall; installs with `--ignore-scripts` must run `argc patch-dependencies`.
The Docker preview does this explicitly. A mismatched dependency patch fails installation. Neon injects the database URL; Terraform supplies
storage configuration. Secrets never enter frontend builds.

PostgreSQL regression suites use `SERAKKI_TEST_DATABASE_URL` for the explicit
local test cluster and create disposable, isolated databases. A minimal local
Auth ID table supplies the same UUID/FK target as Neon; it runs no Auth service.
They cover revision
contention, identity roundtrips, seed deletion markers, save settlement, and
HTTP receipt admission with atomic catalog rollback and authoring independence.
Registration tests run the real SDK against a synthetic upstream response fixture
and real local PostgreSQL: they prove identity/cookie wiring and grant settlement,
not live email delivery. After deploying Auth/SMTP and current application artifacts,
the operator still verifies one real inbox/link/account/role flow on dev.

See [`../README.md`](../README.md) and
[`../../infra/README.md`](../../infra/README.md).
