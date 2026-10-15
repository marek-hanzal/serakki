import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { Pool } from "pg";

/** Each integration test owns one disposable schema in the explicitly selected local PostgreSQL. */
export const createTestPostgresFx = Effect.gen(function* () {
	const connectionString = process.env.SERAKKI_TEST_DATABASE_URL;
	if (
		!connectionString ||
		![
			"127.0.0.1",
			"localhost",
		].includes(new URL(connectionString).hostname)
	)
		return yield* Effect.fail(
			new Error("SERAKKI_TEST_DATABASE_URL must select the local test PostgreSQL."),
		);
	const admin = yield* Effect.acquireRelease(
		Effect.sync(
			() =>
				new Pool({
					connectionString,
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
	return yield* Effect.acquireRelease(
		Effect.sync(
			() =>
				new Pool({
					connectionString,
					options: `-c search_path=${schema}`,
					max: 4,
				}),
		),
		(pool) => Effect.promise(() => pool.end()),
	);
});
