# Serakki API

`src/main.ts` exports a Hono Fetch handler for Neon Functions (Node.js 24).
`/health` returns `{ "status": "ok" }` without database credentials or queries.
`argc web-target-build dev|prod|local api` bundles one standalone `index.mjs`;
no local listener or `node_modules` upload is required by the Function.

The pinned Neon Terraform provider fork in `../terraform-provider-neon` owns
Function deployment, managed Better Auth and custom-domain registration. Its
computed CNAME feeds Bunny DNS in Terraform. `argc web-build` also writes a
deterministic `api.zip`; code/hash and env changes deploy in place. There is no
CLI infrastructure fallback.

The product routes currently share persisted data without authentication or tenancy.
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
The registration boundary does not authenticate or restrict ordinary product routes.
Hono composes canonical root `src/` HTTP and domain owners. PostgreSQL
stores Editor projects, Notes, resource locations, opaque save slots, scalar
preferences, the latest incident, and active publication metadata. Connection
resources may be reused; no process owns a cached project, save or client session.
Kysely supplies typed queries over the PostgreSQL Pool. Versioned
[`SQL migrations`](../../src/database-migration/README.md) run during Terraform
deployment before the Function. Neither capability construction nor HTTP
requests execute DDL or migrations; an unmigrated database rejects data operations.
Health checks and stateless `/api/client/open`/`close` remain database-free.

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
publication; before first activation the catalog is empty. After media upload,
`POST /api/publication/activate` with `{ "hash": "<candidate SHA-256>" }` verifies
`SERAKKI_PACK_ORIGIN/public/publication-receipts/<hash>.json` using a bounded metadata
GET, then atomically activates metadata and inserts initial Editor seeds.
Missing receipts return 424; another candidate hash returns 409. Existing edits
and durable deletion markers prevent later activation from replacing or
resurrecting seeded projects.
First insertion stamps seed creation/update time from the injected Clock.
Catalog listing reads only persisted descriptors, and loading a game reads its
immutable Pack manifest through the shared hash/project-checked reader. Database
game rows retain descriptors and manifest URLs, without a second mutable config
copy. Activation publishes those projections atomically with
the canonical publication and initial project seeds.

Published media URLs point directly to project-scoped Pack CDN assets. `/api/media/editor`
checks the exact resource/version and redirects to its CDN URL or a presigned
private S3 GET. Creating a fresh project publishes only its tiny canonical
placeholder Hero through S3 with one attempt and a ten-second abort timeout.
User media import/replacement, native directory
registration, Build, MCP and optimization are unavailable in this hosted
composition. Node never proxies user media or performs image/audio conversion.

Runtime configuration is `DATABASE_URL` plus `SERAKKI_MY_ORIGIN`,
`SERAKKI_GAME_ORIGIN`, `SERAKKI_STUDIO_ORIGIN`, `SERAKKI_PACK_ORIGIN` and
`S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
Registration additionally uses `NEON_AUTH_BASE_URL`, the canonical
`SERAKKI_API_ORIGIN` and server-only `SERAKKI_AUTH_SECRET` (at least 32 characters)
for the official `@neondatabase/auth/server` toolkit. Terraform provisions the
per-environment cookie secret and passes it to the Function; explicit cloud
preview passes it only to the API process. An unconfigured local API returns 503
for registration while retaining its ordinary health and product routes.
CORS permits only the three configured product origins and supports the existing
credentialed HTTP client. Neon injects the database URL; Terraform supplies
storage configuration. Secrets never enter frontend builds.

PostgreSQL regression suites use `SERAKKI_TEST_DATABASE_URL` for the explicit
local test cluster and create disposable, isolated databases. A minimal local
Auth ID table supplies the same UUID/FK target as Neon; it runs no Auth service.
They cover revision
contention, identity roundtrips, seed deletion markers, save settlement, and
HTTP receipt admission with atomic publication/seed rollback.
Registration tests run the real SDK against a synthetic upstream response fixture
and real local PostgreSQL: they prove identity/cookie wiring and grant settlement,
not live email delivery. After deploying Auth/SMTP and current application artifacts,
the operator still verifies one real inbox/link/account/role flow on dev.

See [`../README.md`](../README.md) and
[`../../infra/README.md`](../../infra/README.md).
