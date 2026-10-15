import { Effect } from "effect";
import { type Kysely, sql } from "kysely";
import { Migrator } from "kysely/migration";
import type { Database } from "~/database/type/Database";
import { migrations } from "../constant/migrations";
import { DatabaseMigrationError } from "../error/DatabaseMigrationError";

/** Deployment owns schema evolution; Kysely owns ordered history and database locking. */
export const migrateDatabaseFx = (database: Kysely<Database>) =>
	Effect.tryPromise({
		try: async () => {
			const schema = (
				await sql<{
					schema: string;
				}>`select current_schema() as schema`.execute(database)
			).rows[0]?.schema;
			if (!schema) throw new Error("The database has no current application schema.");
			const migrator = new Migrator({
				db: database,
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
		},
		catch: (cause) =>
			new DatabaseMigrationError({
				message: "Database migration failed.",
				cause,
			}),
	});
