# Hosted SQL migrations

[`constant/migrations.ts`](constant/migrations.ts) is the ordered Kysely migration
registry. The pre-release baseline contains `0001-user-terms` through
`0004-entitlement` for Terms acceptance, request admission, billing identity and the
current Product/entitlement projection; `0005-user-download` adds the download audit.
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
| `user_download` | Admitted desktop download requests: Auth user, canonical CDN URL, reported source pathname and DB-clock time; no signed token or transfer-completion claim |
| `migration`, `migration_lock` | Kysely migration history and admission |

Stripe Customer IDs are ordinary text. These rows contain account and admission
metadata, never game definitions, storage catalogues or application payloads.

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

PostgreSQL suites use `SERAKKI_TEST_DATABASE_URL` and disposable local databases.
The selected local role needs `CREATEDB`; the Auth DDL failure probe also creates
an event trigger in its disposable database. Each fixture runs the real shared
Auth and application migrations, without sharing account rows or requiring an
email service. The compiled-runner tests hold the outer gate to prove admission
precedes Auth DDL, then cover concurrent/repeated runs, retained rows, interrupted
Auth rollback and recovery, and application rollback plus nonzero exit and retry.
Domain suites protect native Admin permissions, registration role/Terms settlement,
five-minute cache renewal, durable logout and live ban admission.
The Stripe suite protects exclusive account/Customer ownership under concurrent
inserts and account-scoped cleanup through the Auth foreign key.

`user_download(user, url, source, at)` is an append-only audit without a primary or
unique key. Every append remains a separate row, including identical requests with
the same timestamp. `(user, at)` indexes account history. The native Auth UUID FK
cascades account deletion. `at` defaults to `clock_timestamp()` after download
admission. Issuance appends the canonical full CDN URL without its temporary bearer
token before returning either public or signed access; failed writes issue no
destination.

The pre-stable `0005-user-download` definition has been simplified in place by
explicit product-owner decision. A fresh database creates no surrogate `id`.
For an existing database that already recorded `0005`, the migration runner does not
replay this edit: align that database explicitly with
`ALTER TABLE user_download DROP COLUMN id` in an operator-owned transaction after
checking the exact target and column dependencies. PostgreSQL removes the column's
own primary key and identity sequence; no `CASCADE` is requested. Existing audit
values, the Auth FK, DB-clock default and `(user, at)` index remain intact. An
unexpected external dependency blocks the ALTER instead of being removed. The
ALTER needs an exclusive table lock and waits for active transactions. No new
migration, history rewrite, reset, data copy, backfill or runtime DDL is involved.
