# Hosted SQL migrations

[`constant/migrations.ts`](constant/migrations.ts) is the ordered Kysely migration
registry. The pre-release baseline contains five migrations, `0001-role` through
`0005-stripe`, for account roles, Terms acceptance, request admission and billing
identity. Projects, resources, saves, preferences and incidents live in private
account-scoped S3 storage. Product definitions and licenses belong to Stripe;
PostgreSQL contains no product catalogue or user license assignments.

A fresh database receives the Better Auth schema and then this baseline. Existing
databases must be aligned explicitly before running a rewritten pre-release
baseline; the runner never resets schemas or silently repairs migration history.
[`../authentication/fn/createAuthOptionsFn.ts`](../authentication/fn/createAuthOptionsFn.ts)
owns the shared runtime and migration configuration. The API uses `better-auth/minimal`
with an explicit PostgreSQL Kysely adapter; this deployment runner retains the full
Better Auth migration API. Better Auth generates its
tables in the explicit `auth` schema with native UUID account and session IDs;
application foreign keys reference `auth.user(id)`. Its `rate` table belongs to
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
| `role`, `user_role` | Application roles and explicit user memberships |
| `user_terms` | First verified Welcome settlement time per Auth account |
| `rate_limit` | One reusable request window and saturating request count per verified Auth account |
| `stripe` | The sole association between an Auth account and a Stripe Customer |
| `migration`, `migration_lock` | Kysely migration history and admission |

Role identities cross PostgreSQL as JSON-encoded text, preserving NUL and
unpaired UTF-16. Their account references remain native Auth UUIDs.
Stripe Customer IDs are ordinary text. These rows contain account and admission
metadata, never game definitions, storage catalogues or application payloads.

`0001-role` creates `role(id)` and `user_role(user, role)`, without time bounds or
role hierarchy. The user is a native Auth UUID; the role is a JSON-encoded exact
identity. Auth deletion cascades only that account's memberships; referenced role
identities cannot be deleted. `0002-role-seed`
adds the `root` and `user` identities and assigns neither to any account.
[`assignRoleFx`](../role/fx/assignRoleFx.ts) adds one explicit membership
idempotently. [`readUserRolesFx`](../role/fx/readUserRolesFx.ts) queries current
memberships without defaults or a cache. Registration explicitly assigns `user`
after verifying a live Auth session; retries preserve other memberships.
Roles grant no licenses.

`0003-user-terms` adds `user_terms(user, at)`. Registration completes the
verified user's Terms record and fixed `user` membership in one transaction at
first Welcome settlement. The user primary key retains that first time on retry;
no registration receipt or pending-registration record is stored. Completed
accounts skip these writes, including any regrant of revoked membership;
Auth deletion cascades the account's acceptance row. Migrations create no
acceptance records. Document versions remain presentation metadata from `TERMS.md`;
registration neither records nor compares them.

`0004-rate-limit` adds `rate_limit(user, expiresAt, requests)` and an expiry index.
The native Auth UUID primary key bounds each account to one reused window;
Auth deletion cascades its row. Runtime admission atomically consumes the shared
300/minute budget using PostgreSQL time. New windows delete at most 100 rows whose
last window expired over a day ago, without a cron or runtime DDL. This table
contains admission metadata only, never project or save payloads.

`0005-stripe` adds `stripe(user, customer)`. The native Auth UUID primary key admits
at most one Customer per account; the unique, non-null text `customer` prevents
sharing a Stripe Customer across accounts. Auth deletion cascades only the local
association; it does not delete anything in Stripe. An account can exist without
this row. Verified registration ensures the Customer after its Terms and role
transaction settles. The association belongs only here, without a reverse user
ID in Stripe Customer metadata or changes to the Auth user shape.

After deploying the migrations and creating your ordinary Auth account, assign
your own `root` membership manually using its verified Auth UUID:

```sql
INSERT INTO user_role ("user", role)
VALUES ('<AUTH_UUID>'::uuid, '"root"')
ON CONFLICT ("user", role) DO NOTHING;
```

The quotes inside `'"root"'` are the stored JSON identity. Registration explicitly
assigns `user` when the verified account completes setup.
Adding `root` preserves that membership; the roles have no hierarchy.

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
Domain suites protect exact role identities, registration settlement and request admission.
The Stripe suite protects exclusive account/Customer ownership under concurrent
inserts and account-scoped cleanup through the Auth foreign key.
