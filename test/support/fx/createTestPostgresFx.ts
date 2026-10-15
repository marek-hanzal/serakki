import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { Database } from "~/database/type/Database";
import { migrateDatabaseFx } from "~/database-migration/fx/migrateDatabaseFx";

/** Each integration test owns one disposable schema in the explicitly selected local PostgreSQL. */
export const createTestPostgresFx = ({ migrate = true }: { readonly migrate?: boolean } = {}) =>
	Effect.gen(function* () {
		const configuredUrl = process.env.SERAKKI_TEST_DATABASE_URL;
		if (
			!configuredUrl ||
			![
				"127.0.0.1",
				"localhost",
			].includes(new URL(configuredUrl).hostname)
		)
			return yield* Effect.fail(
				new Error("SERAKKI_TEST_DATABASE_URL must select the local test PostgreSQL."),
			);
		const admin = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Pool({
						connectionString: configuredUrl,
					}),
			),
			(pool) => Effect.promise(() => pool.end()),
		);
		const schema = yield* Effect.sync(() => `serakki_test_${randomUUID().replaceAll("-", "")}`);
		yield* Effect.acquireRelease(
			Effect.tryPromise(() => admin.query(`CREATE SCHEMA ${schema}`)),
			() =>
				Effect.promise(async () => {
					await admin.query(`DROP SCHEMA ${schema} CASCADE`);
				}),
		);
		const scopedUrl = new URL(configuredUrl);
		scopedUrl.searchParams.set("options", `-c search_path=${schema}`);
		const connectionString = scopedUrl.toString();
		const pool = new Pool({
			connectionString,
			max: 4,
		});
		const database = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Kysely<Database>({
						dialect: new PostgresDialect({
							pool,
						}),
					}),
			),
			(database) => Effect.promise(() => database.destroy()),
		);
		if (migrate) yield* migrateDatabaseFx(database);
		return {
			pool,
			database,
			connectionString,
			schema,
		};
	});
