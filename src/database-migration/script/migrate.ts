import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { Database } from "~/database/type/Database";
import { migrateDatabaseFx } from "../fx/migrateDatabaseFx";

let database: Kysely<Database> | undefined;
try {
	const connectionString = process.env.DATABASE_URL;
	if (!connectionString) throw new Error("DATABASE_URL is required for migrations.");
	const url = new URL(connectionString);
	if (
		![
			"postgres:",
			"postgresql:",
		].includes(url.protocol) ||
		url.hostname.includes("-pooler.")
	)
		throw new Error("Migrations require a direct PostgreSQL connection.");
	database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool({
				connectionString,
				max: 1,
				connectionTimeoutMillis: 30_000,
			}),
		}),
	});
	const results = await Effect.runPromise(migrateDatabaseFx(database));
	for (const result of results) console.info(`${result.migrationName}: ${result.status}`);
	console.info("Database migrations completed.");
} catch (cause) {
	console.error(
		"Database migration failed.",
		cause instanceof Error ? cause.message : "Unknown error",
	);
	process.exitCode = 1;
} finally {
	await database?.destroy();
}
