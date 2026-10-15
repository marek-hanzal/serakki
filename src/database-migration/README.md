# Hosted SQL migrations

[`constant/migrations.ts`](constant/migrations.ts) is the ordered Kysely migration
registry. Applied migrations are immutable and independent of current application
schemas. Add the next numbered migration for every SQL shape change. The initial
baseline creates the hosted application tables; portable project/save admission
still follows [`VERSION.md`](../../VERSION.md).

[`../database/type/Database.ts`](../database/type/Database.ts) owns the current
typed query shape. [`../database/fx/withDatabaseTransactionFx.ts`](../database/fx/withDatabaseTransactionFx.ts)
owns runtime transaction lifetimes and the Effect callback bridge; project/save
owners retain their own locks and settlement policy. SQL tables use short singular snake_case names and columns
use camelCase. The configured application schema is PostgreSQL's current schema
(normally `public`); dev and prod use the same migrations in separate databases.

| Table | Owner |
| --- | --- |
| `project`, `project_seed`, `project_resource` | Canonical authoring snapshots, insert-only seed markers and indexed resource locations |
| `game`, `publication` | Activated immutable game snapshots and catalog metadata |
| `save_package`, `save` | Per-package save admission and opaque slot bytes/timestamps |
| `preference`, `incident` | Scalar preferences and latest troubleshooting snapshot |
| `license`, `user_license` | Resource identities and individual users' access windows |
| `role`, `user_role` | Application roles and explicit user memberships |
| `user_terms` | Accepted Terms versions and original acceptance time per Auth account |
| `migration`, `migration_lock` | Kysely migration history and admission |

Identifiers and resource location strings cross PostgreSQL as JSON-encoded text,
preserving NUL and unpaired UTF-16. Project/publication bodies remain validated
JSON text; save bodies remain bytea. Query types do not replace canonical domain
validation or introduce a second gameplay model.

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

`0005-user-terms` adds `user_terms(user, version, at)`. Registration completes the
verified user's signed email-bound acceptance and fixed `user` membership in one
transaction. The user/version primary key retains the first acceptance time on
retry; Auth deletion cascades the account's acceptance rows. Migrations create
no acceptance records. My and API derive the presented version from `TERMS.md`
at build time, and a stale form cannot silently accept a newer version.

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

`argc web-build dev|prod` builds `migration/migrate.mjs` beside the API archive.
`argc web-migration-build dev|prod|local` builds only this artifact, without
database or provider credentials. Terraform's script execution resource runs it
with the direct Neon `DATABASE_URL` before deploying the Function. Kysely owns
database history and locking; the execution resource only launches the program.
A failed migration exits nonzero and stops dependent deployment.

The runner uses one connection and always closes it. Runtime HTTP capabilities
never migrate or create tables; missing tables produce an ordinary operation
failure. Dependency Cruiser prevents shipped code from importing this migration
domain. `argc app-preview` runs the built program before starting its listener when an
explicit `DATABASE_URL` is supplied. Without it, public application startup needs
no database. Docker preview runs the migration before starting its one Start server.

Game media admission is separate from SQL schema history. Publication activation
replaces only the completed-game catalog after its static readiness receipt exists;
it never creates or updates Editor projects. Authoring snapshots and insert-only
seed markers belong to the project repository and keep their independent lifecycle.

PostgreSQL suites use `SERAKKI_TEST_DATABASE_URL` and disposable local databases.
The selected local role needs `CREATEDB`. Each fixture owns a minimal
`neon_auth.user(id uuid)` target as well as its application tables; this checks the
real cross-schema FK without sharing Auth rows or running an authentication service.
The compiled-runner tests prove fresh/concurrent/repeated admission, retained
rows, and rollback plus nonzero exit on DDL failure. Repository suites protect
exact identities, canonical authoring, atomic projections and partial save-slot
settlement.
