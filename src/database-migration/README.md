# Hosted SQL migrations

[`constant/migrations.ts`](constant/migrations.ts) is the ordered Kysely migration
registry. The pre-release baseline targets fresh databases; removing the old
payload tables requires a deliberate database reset, not a removal migration or
compatibility reader. The current registry contains seven migrations, `0001-license`
through `0007-stripe`, for account access, request admission and billing identity.
Projects, resources, saves, preferences and incidents live in private account-scoped
S3 storage.

[`../database/type/Database.ts`](../database/type/Database.ts) owns the current
typed query shape. [`../database/fx/withDatabaseTransactionFx.ts`](../database/fx/withDatabaseTransactionFx.ts)
owns runtime transaction lifetimes and the Effect callback bridge. SQL tables use short singular snake_case names and columns
use camelCase. The configured application schema is PostgreSQL's current schema
(normally `public`); dev and prod use the same migrations in separate databases.

| Table | Owner |
| --- | --- |
| `license`, `user_license` | Resource identities and individual users' access windows |
| `role`, `user_role` | Application roles and explicit user memberships |
| `user_terms` | Original Terms acceptance time per Auth account |
| `rate_limit` | One reusable request window and saturating request count per verified Auth account |
| `stripe` | The sole association between an Auth account and a Stripe Customer |
| `migration`, `migration_lock` | Kysely migration history and admission |

Application identifiers cross PostgreSQL as JSON-encoded text, preserving NUL
and unpaired UTF-16. Managed Auth references remain native UUIDs. Query types do
not replace canonical domain validation or introduce a second gameplay model.

`0001-license` adds a minimal catalog: `license.id` is the exact resource identity,
stored as JSON text. `user_license` contains only `user`, `license`, `from` and
`to`; its primary key admits one assignment per user/resource. `user` is a native
UUID referencing managed `neon_auth.user.id`, not a JSON-encoded application ID.
Deleting an Auth user cascades only that user's assignments; a referenced catalog
entry cannot be deleted. Terraform waits for Auth provisioning before migrations.

`0002-license-seed` adds the resource identities `serakki`, `serakki-mini` and
`studio` to the catalog. It creates no user assignments.

[`LicenseGrantSchema`](../license/schema/LicenseGrantSchema.ts) owns the input
window. Nullable `timestamptz` bounds are unbounded when null; `from` is inclusive
and `to` exclusive. Both schema validation and a database constraint require
`from < to` when both exist. The catalog has no seasons or time bounds.
[`assignLicenseFx`](../license/fx/assignLicenseFx.ts) atomically replaces the entire
window for a user/resource pair; it neither creates users nor invents catalog
resources. [`readUserLicensesFx`](../license/fx/readUserLicensesFx.ts) reads current
active assignments using the injected Clock, without a cached active flag or cron.
These operations are preparation only: registration, API authorization, player
isolation, automatic free grants and Pack protection are not connected to them yet.

`0003-role` creates `role(id)` and `user_role(user, role)`, without time bounds or
role hierarchy. The user is a native Auth UUID; the role is a JSON-encoded exact
identity, with the same foreign-key deletion policy as licenses. `0004-role-seed`
adds `root` and `user` to the catalog and assigns neither to any account.
[`assignRoleFx`](../role/fx/assignRoleFx.ts) adds one explicit membership
idempotently. [`readUserRolesFx`](../role/fx/readUserRolesFx.ts) queries current
memberships without defaults or a cache. Registration explicitly assigns `user`
after verifying a live managed-Auth session; retries preserve other memberships.
Roles grant no licenses. Product API authorization, official-project ownership
and a root dashboard remain separate work.

`0005-user-terms` adds `user_terms(user, at)`. Registration completes the
verified user's signed email-bound acceptance and fixed `user` membership in one
transaction. The user primary key retains the first acceptance time on retry;
Auth deletion cascades the account's acceptance row. Migrations create no
acceptance records. Document versions remain presentation metadata from `TERMS.md`;
registration neither records nor compares them.

`0006-rate-limit` adds `rate_limit(user, expiresAt, requests)` and an expiry index.
The native Auth UUID primary key bounds each account to one reused window;
Auth deletion cascades its row. Runtime admission atomically consumes the shared
300/minute budget using PostgreSQL time. New windows delete at most 100 rows whose
last window expired over a day ago, without a cron or runtime DDL. This table
contains admission metadata only, never project or save payloads.

`0007-stripe` adds `stripe(user, customer)`. The native Auth UUID primary key admits
at most one Customer per account; the unique, non-null text `customer` prevents
sharing a Stripe Customer across accounts. Auth deletion cascades only the local
association; it does not delete anything in Stripe. An account can exist without
this row. Customer creation and checkout are not wired yet. The association belongs
only here, without a reverse user ID in Stripe Customer metadata or changes to the
managed Auth user shape.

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
with the direct Neon `DATABASE_URL` before deploying the Function. Kysely owns
database history and locking; the execution resource only launches the program.
A failed migration exits nonzero and stops dependent deployment.

The runner uses one connection and always closes it. Runtime HTTP capabilities
never migrate or create tables; missing tables produce an ordinary operation
failure. Dependency Cruiser prevents shipped code from importing this migration
domain. Terraform apply alone runs production migrations before dependent Function
deployment. `argc preview-web` loads the deployed dev runtime configuration and
starts the already prepared Start application without building or migrating. Run
`argc deploy dev` after schema changes, then `argc build-web` before local preview.
Credential-free application builds and Terraform plan never run migrations.

Published game packs and storage discovery have no PostgreSQL tables or activation
lifecycle. Their storage admission is independent of SQL schema history. Authoring
files retain their account-scoped repository lifecycle.

PostgreSQL suites use `SERAKKI_TEST_DATABASE_URL` and disposable local databases.
The selected local role needs `CREATEDB`. Each fixture owns a minimal
`neon_auth.user(id uuid)` target as well as its application tables; this checks the
real cross-schema FK without sharing Auth rows or running an authentication service.
The compiled-runner tests prove fresh/concurrent/repeated admission, retained
rows, and rollback plus nonzero exit on DDL failure. Account suites protect exact identities and grant/registration settlement;
portable persistence suites protect authoring files and save slots.
The Stripe suite protects exclusive account/Customer ownership under concurrent
inserts and account-scoped cleanup through the managed Auth foreign key.
