import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import type { Database } from "~/database/type/Database";
import { migrateDatabaseFx } from "~/database-migration/fx/migrateDatabaseFx";

/** Each isolated database receives the real Auth and application migration baseline. */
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
		const closed: Promise<void>[] = [];
		pool.on("connect", (client) => {
			closed.push(new Promise((resolveFn) => client.once("end", resolveFn)));
		});
		yield* Effect.addFinalizer(() =>
			Effect.promise(async () => {
				// Raw fixture queries can use the pool before Kysely initializes its driver.
				if (!pool.ending) await pool.end();
				// pg-pool can resolve end() before the client sockets have actually closed.
				await Promise.all(closed);
			}),
		);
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
			schema: "public",
		};
	});
