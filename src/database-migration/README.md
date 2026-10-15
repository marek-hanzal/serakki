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
| `migration`, `migration_lock` | Kysely migration history and admission |

Identifiers and resource location strings cross PostgreSQL as JSON-encoded text,
preserving NUL and unpaired UTF-16. Project/publication bodies remain validated
JSON text; save bodies remain bytea. Query types do not replace canonical domain
validation or introduce a second gameplay model.

`argc web-build dev|prod` builds `migration/migrate.mjs` beside the API archive.
`argc web-migration-build dev|prod|local` builds only this artifact, without
database or provider credentials. Terraform's script execution resource runs it
with the direct Neon `DATABASE_URL` before deploying the Function. Kysely owns
database history and locking; the execution resource only launches the program.
A failed migration exits nonzero and stops dependent deployment.

The runner uses one connection and always closes it. Runtime HTTP capabilities
never migrate or create tables; missing tables produce an ordinary operation
failure. Dependency Cruiser prevents shipped code from importing this migration
domain. `argc web-api-preview` explicitly runs the built program before starting
the local listener.

Game media admission and initial project content are separate from SQL schema
history. Publication activation still inserts seeds atomically with the catalog,
only after the static media readiness receipt exists. Deployment never overwrites
authored changes or resurrects intentionally deleted seed projects.

PostgreSQL suites use `SERAKKI_TEST_DATABASE_URL` and disposable local schemas.
The compiled-runner tests prove fresh/concurrent/repeated admission, retained
rows, and rollback plus nonzero exit on DDL failure. Repository suites protect
exact identities, canonical authoring, atomic projections and partial save-slot
settlement.
