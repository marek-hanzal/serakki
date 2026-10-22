# Hosted SQL migrations

[`constant/migrations.ts`](constant/migrations.ts) is the ordered Kysely migration
registry. The pre-release baseline contains `0001-user-terms` through
`0004-entitlement` for Terms acceptance, request admission, billing identity and the
current Product/entitlement projection; `0005-user-download` adds the download audit.
`0006-mail-subscription` adds optional per-category email choices, with no backfill.
`0007-user-notice` records availability notifications for immutable paid purchase confirmations.
Projects, resources, saves, preferences and incidents
live in private account-scoped S3 storage. Product definitions and purchase evidence
belong to Stripe; PostgreSQL contains no product catalogue. The shared synchronizer
replaces the Customer's Product/entitlement set under the Customer row lock. Webhooks
and authenticated manual Refresh invoke it; ordinary entitlement reads use SQL.

A fresh database receives the Better Auth schema and then this baseline. Existing
databases must be aligned explicitly before running a rewritten pre-release
baseline; the runner never resets schemas or silently repairs migration history.
[`../authentication/fn/createAuthOptionsFn.ts`](../authentication/fn/createAuthOptionsFn.ts)
owns the shared runtime and migration configuration. The API uses `better-auth/minimal`
with an explicit PostgreSQL Kysely adapter; this deployment runner retains the full
Better Auth migration API. Better Auth generates its
tables in the explicit `auth` schema with native UUID account and session IDs;
application foreign keys reference `auth.user(id)`. The native Admin plugin owns
`auth.user.role`, `banned`, `banReason`, `banExpires` and
`auth.session.impersonatedBy`; application migrations never duplicate these fields. Its `rate` table belongs to
pre-auth HTTP admission, separately from the application's verified-user budget.
The public catalogue refresh reuses one fixed `catalog/refresh` key there for its
global five-minute request budget; no catalogue payload or new schema is stored.

[`../database/type/Database.ts`](../database/type/Database.ts) owns the current
typed query shape. [`../database/fx/withDatabaseTransactionFx.ts`](../database/fx/withDatabaseTransactionFx.ts)
owns runtime transaction lifetimes and the Effect callback bridge.
SQL tables use short singular snake_case names and
columns use camelCase. The configured application schema is PostgreSQL's current schema
(normally `public`); dev and prod use the same migrations in separate databases.

| Table | Owner |
| --- | --- |
| `user_terms` | First verified Welcome settlement time per Auth account |
| `rate_limit` | One reusable request window and saturating request count per verified Auth account |
| `stripe` | The sole association between an Auth account and a Stripe Customer |
| `product` | Current observed native Products per exact Auth account/Stripe Customer pair |
| `entitlement` | Current granted Feature keys, bound to the exact parent Product |
| `user_download` | First admitted desktop download or browser Serapack acquisition per Auth user and canonical CDN or Board URL, with its DB-clock time; no signed token or transfer-completion claim |
| `mail_subscription` | Active optional email categories and their opt-in time; `(user, category)` is the key, withdrawal removes the row and Auth deletion cascades |
| `user_notice` | Paid confirmation availability per `(user, document)` and original HTML `sha256`; nullable `at` becomes its first DB-clock acknowledgment time |
| `migration`, `migration_lock` | Kysely migration history and admission |

Stripe Customer IDs are ordinary text. These rows contain account and admission
metadata, never game definitions, storage catalogues or application payloads.

`0007-user-notice` adds `user_notice(user, document, sha256, at)`, with an Auth UUID
FK and cascading account deletion. Shared purchase synchronization registers a paid
document only after immutable S3 receipt publication, in the same SQL transaction as
its entitlement snapshot. A retry inserts with `ON CONFLICT DO NOTHING`, including
reuse of an existing receipt; it never clears a prior acknowledgment. Free orders
create no notice. A null `at` requires an availability notice before non-Mini cloud
Game acquisition or desktop issuance. Acknowledgment checks the account and exact
original HTML hash, then sets `clock_timestamp()` only while `at IS NULL`, retaining
the first value under concurrent retries. It does not claim reading, downloading,
new legal consent or a completed transfer. Ordinary gates query SQL only; pending
document presentation and acknowledgment verify the existing private receipt and
HTML. There is no automatic backfill or rewrite of stored contracts.

Native Admin defines `root` with administrative permissions and `user` without
them. New Auth accounts have no application role. Welcome adds `user` directly to
the native comma-separated role field in the same transaction as Terms, preserving
an existing `root` and avoiding duplicate memberships. Roles grant no licenses.

`0001-user-terms` adds `user_terms(user, at)`. Registration completes the
verified user's Terms record and fixed `user` membership in one transaction at
first Welcome settlement. The user primary key retains that first time on retry;
no registration receipt or pending-registration record is stored. Completed
accounts skip these writes, including any regrant of revoked membership;
Auth deletion cascades the account's acceptance row. Migrations create no
acceptance records. Document versions remain presentation metadata from `TERMS.md`;
registration neither records nor compares them.

`0002-rate-limit` adds `rate_limit(user, expiresAt, requests)` and an expiry index.
The native Auth UUID primary key bounds each account to one reused window;
Auth deletion cascades its row. Runtime admission reads the current native Auth ban and atomically consumes the
shared 300/minute budget in the same SQL statement using PostgreSQL time. Missing
or actively banned accounts are denied before budget or protected work; expired
temporary bans permit admission. New windows delete at most 100 rows whose
last window expired over a day ago, without a cron or runtime DDL. This table
contains admission metadata only, never project or save payloads.

`0003-stripe` adds `stripe(user, customer)`. The native Auth UUID primary key admits
at most one Customer per account; the unique, non-null text `customer` prevents
sharing a Stripe Customer across accounts. The unique `(user, customer)` pair is the
FK target for observed Products. Auth deletion cascades local Products and grants;
it does not delete anything in Stripe. An account can exist without
this row. Verified registration ensures the Customer after its Terms and role
transaction settles. The association belongs only here, without a reverse user
ID in Stripe Customer metadata or changes to the Auth user shape.

`0004-entitlement` adds `product(user, customer, id, code)` and
`entitlement(user, customer, product, feature)`. All fields are required. Product
codes and Feature keys reject blank values; missing native product codes use
explicit `unknown`. Products reference no public catalogue. The parent key
`(user, customer, id)` and child key `(user, customer, product, feature)` retain
current data only. Composite FKs enforce `product(user, customer) → stripe(user,
customer)` and `entitlement(user, customer, product) → product(user, customer, id)`.
Both cascade deletes. Customer indexes support synchronization and direct lookup;
primary-key prefixes support Auth-user reads. Unknown and currently ungranted
Products remain parents with no children. State, timestamps and history are absent.
Reset old development schemas before deploying this rewritten pre-release baseline;
no compatibility reader, data rewrite or backfill is supplied.

After deploying the migrations and completing ordinary account setup, assign
your own `root` membership manually using its verified Auth UUID:

```sql
UPDATE auth."user"
SET role = 'root,user'
WHERE id = '<AUTH_UUID>'::uuid;
```

Sign in again after a manual role change to refresh the signed session snapshot.
Only `root` receives native Admin permissions. The raw Admin HTTP API is not
published; account bans use native Admin operations in trusted server contexts.

Terraform's plan-time compiler builds `migration/migrate.mjs` beside the API archive,
without database or provider credentials. Migration preparation is an internal
build step. Terraform's script execution resource runs it
with the direct Neon `DATABASE_URL` before deploying the Function. Migration needs
no runtime Auth secret, origin, email provider or Stripe credentials.
A failed migration exits nonzero and stops dependent deployment.

[`fx/migrateDatabaseFx.ts`](fx/migrateDatabaseFx.ts) pins one connection and holds a
session advisory lock across Auth introspection, Auth DDL and the application
migrations. Better Auth's generated DDL runs in one PostgreSQL transaction; an
intermediate failure leaves no partial Auth change. Kysely then owns its application
transaction, history and separate lock. If that phase fails, completed Auth DDL
remains and application DDL rolls back; a subsequent run resumes from those actual
schemas. Kysely must own its transaction so it can release its session lock after
a failed DDL rollback. The outer lock is released before returning the connection.

The runner uses one connection and always closes it. Runtime HTTP capabilities
never migrate or create tables; missing tables produce an ordinary operation
failure. Dependency Cruiser prevents shipped code from importing this migration
domain. Terraform apply alone runs production migrations before dependent Function
deployment. `argc preview-web` loads the deployed dev runtime configuration and
starts the already prepared Start application without building or migrating. Run
`argc deploy dev` after schema changes, then `argc build-web` before local preview.
Credential-free application builds and Terraform plan never run migrations.

Published game packs and storage discovery have no PostgreSQL tables or activation
lifecycle. Their storage admission is independent of SQL schema history.

`0005-user-download` creates `user_download(user, url, at)` with a unique
`(user, url)` constraint. `at` defaults to `clock_timestamp()` after download
admission; `(user, at)` indexes the account's first-request evidence. The native
Auth UUID FK cascades account deletion. Issuance inserts the canonical full CDN
URL without its temporary bearer token before returning public or signed access.
Browser Serapack acquisition uses the canonical absolute Board URL in the same
column after current content admission and before returning a non-empty pack.
`ON CONFLICT (user, url) DO NOTHING` retains the first row and timestamp under
repeated or concurrent requests. Every issuance independently checks current
entitlement and produces a current destination; the evidence row is not an access
grant. Failed evidence writes issue no destination or pack. No referrer path is stored.

The pre-stable baseline is edited in place by explicit product-owner decision.
The runner does not replay an already recorded `0005`; an operator must align an
existing database with this definition after verifying its target and data.
Runtime requests perform no DDL, migration-history rewrite or compatibility repair.

For an existing `user_download(user, url, source, at)` table, coordinate this SQL
with the API deployment: stop or drain the old API's download issuance first,
because it still inserts the removed `source` column. Check the exact environment,
table definition and dependencies before applying. The transaction blocks writers,
keeps the earliest `at` for each pair (physical tuple order only breaks equal-time
ties), drops the source path and installs the same constraint as the baseline:

```sql
BEGIN;
LOCK TABLE public.user_download IN ACCESS EXCLUSIVE MODE;
WITH ranked AS (
  SELECT ctid, row_number() OVER (
    PARTITION BY "user", url ORDER BY at, ctid
  ) AS position
  FROM public.user_download
)
DELETE FROM public.user_download AS download
USING ranked
WHERE download.ctid = ranked.ctid AND ranked.position > 1;
ALTER TABLE public.user_download DROP COLUMN source;
ALTER TABLE public.user_download
  ADD CONSTRAINT "user_download_[user,url]_uq" UNIQUE ("user", url);
COMMIT;
```

Deploy the API matching this schema before resuming issuance. There is no `CASCADE`,
migration-history edit or automatic fallback; an unexpected dependency fails the
transaction. Existing account FKs, the DB-clock default and `(user, at)` index stay
intact. Rolling back the code also needs an explicitly coordinated schema plan.
