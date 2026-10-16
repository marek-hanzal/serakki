import { getMigrations } from "better-auth/db/migration";
import { Effect } from "effect";
import { type Kysely, sql } from "kysely";
import { Migrator } from "kysely/migration";
import { createAuthOptionsFn } from "~/authentication/fn/createAuthOptionsFn";
import type { Database } from "~/database/type/Database";
import { migrations } from "../constant/migrations";
import { DatabaseMigrationError } from "../error/DatabaseMigrationError";

/** One pinned connection serializes Auth DDL and application history before deployment. */
export const migrateDatabaseFx = (database: Kysely<Database>) =>
	Effect.tryPromise({
		try: () =>
			database.connection().execute(async (connection) => {
				// This distinct session lock covers Auth introspection before Kysely takes its own lock.
				await sql`select pg_advisory_lock(hashtextextended('serakki-migration', 0))`.execute(
					connection,
				);
				try {
					const schema = (
						await sql<{
							schema: string;
						}>`select current_schema() as schema`.execute(connection)
					).rows[0]?.schema;
					if (!schema) throw new Error("The database has no current application schema.");
					await connection.transaction().execute(async (transaction) => {
						const auth = await getMigrations(
							createAuthOptionsFn({
								database: transaction,
							}),
						);
						await auth.runMigrations();
					});
					// Kysely owns its transaction so its session lock is released after a DDL rollback.
					const migrator = new Migrator({
						db: connection,
						migrationTableSchema: schema,
						migrationTableName: "migration",
						migrationLockTableName: "migration_lock",
						provider: {
							getMigrations: async () => migrations,
						},
					});
					const { error, results } = await migrator.migrateToLatest();
					if (error !== undefined) throw error;
					return results ?? [];
				} finally {
					await sql`select pg_advisory_unlock(hashtextextended('serakki-migration', 0))`.execute(
						connection,
					);
				}
			}),
		catch: (cause) =>
			new DatabaseMigrationError({
				message: "Database migration failed.",
				cause,
			}),
	});
