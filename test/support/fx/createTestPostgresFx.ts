import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { Database } from "~/database/type/Database";
import { migrateDatabaseFx } from "~/database-migration/fx/migrateDatabaseFx";

/** Database isolation lets each test own the cross-schema Neon Auth FK target too. */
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
		const name = yield* Effect.sync(() => `serakki_test_${randomUUID().replaceAll("-", "")}`);
		yield* Effect.acquireRelease(
			Effect.tryPromise(() => admin.query(`CREATE DATABASE ${name} TEMPLATE template0`)),
			() =>
				Effect.promise(async () => {
					await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
				}),
		);
		const scopedUrl = new URL(configuredUrl);
		scopedUrl.pathname = `/${name}`;
		scopedUrl.searchParams.set("options", "-c search_path=public");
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
		// Only the deployed UUID/FK contract is mirrored; this fixture does not run Better Auth.
		yield* Effect.tryPromise(() =>
			pool.query(
				'CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY)',
			),
		);
		if (migrate) yield* migrateDatabaseFx(database);
		return {
			pool,
			database,
			connectionString,
			schema: "public",
		};
	});
