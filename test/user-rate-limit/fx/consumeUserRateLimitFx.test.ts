import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import type { Database } from "~/database/type/Database";
import { consumeUserRateLimitFx } from "~/user-rate-limit/fx/consumeUserRateLimitFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("PostgreSQL user request budget", () => {
	it("shares one atomic budget across independent pools, isolates users and renews an expired window", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool, connectionString } = yield* createTestPostgresFx();
					const second = yield* Effect.acquireRelease(
						Effect.sync(
							() =>
								new Kysely<Database>({
									dialect: new PostgresDialect({
										pool: new Pool({
											connectionString,
											max: 4,
										}),
									}),
								}),
						),
						(db) => Effect.promise(() => db.destroy()),
					);
					const user = {
						id: randomUUID(),
						email: "player@example.test",
					};
					const other = {
						...user,
						id: randomUUID(),
					};
					yield* Effect.promise(() =>
						pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest(ARRAY[$1, $2]::uuid[]) AS id`,
							[
								user.id,
								other.id,
							],
						),
					);
					const results = yield* Effect.all(
						Array.from(
							{
								length: 320,
							},
							(_, index) =>
								consumeUserRateLimitFx({
									database: index % 2 === 0 ? database : second,
									user,
								}).pipe(Effect.result),
						),
						{
							concurrency: "unbounded",
						},
					);
					expect(results.filter((result) => result._tag === "Success")).toHaveLength(300);
					for (const result of results)
						if (result._tag === "Failure") {
							expect(result.failure.reason).toBe("limit");
							expect(result.failure.retryAfter).toBeGreaterThan(0);
							expect(result.failure.retryAfter).toBeLessThanOrEqual(60);
						}
					yield* consumeUserRateLimitFx({
						database: second,
						user: other,
					});
					const before = yield* Effect.promise(() =>
						database
							.selectFrom("rate_limit")
							.selectAll()
							.where("user", "=", user.id)
							.executeTakeFirstOrThrow(),
					);
					expect(before.requests).toBe(301);
					expect(
						(yield* consumeUserRateLimitFx({
							database,
							user,
						}).pipe(Effect.result))._tag,
					).toBe("Failure");
					expect(
						yield* Effect.promise(() =>
							database
								.selectFrom("rate_limit")
								.selectAll()
								.where("user", "=", user.id)
								.executeTakeFirstOrThrow(),
						),
					).toEqual(before);
					// Move persisted expiry across the DB-clock boundary without sleeping or replacing SQL time.
					yield* Effect.promise(() =>
						pool.query(
							'UPDATE rate_limit SET "expiresAt" = statement_timestamp() WHERE "user" = $1',
							[
								user.id,
							],
						),
					);
					yield* consumeUserRateLimitFx({
						database: second,
						user,
					});
					const renewed = yield* Effect.promise(() =>
						database
							.selectFrom("rate_limit")
							.selectAll()
							.where("user", "=", user.id)
							.executeTakeFirstOrThrow(),
					);
					expect(renewed.requests).toBe(1);
					expect(renewed.expiresAt.getTime()).toBeGreaterThanOrEqual(
						before.expiresAt.getTime(),
					);
					expect(
						yield* Effect.promise(() =>
							database.selectFrom("rate_limit").selectAll().execute(),
						),
					).toHaveLength(2);
				}),
			),
		);
	});

	it("bounds idle-row cleanup, preserves active budgets and cascades account deletion", async () => {
		await Effect.runPromise(
			Effect.scoped(
				createTestPostgresFx().pipe(
					Effect.flatMap(({ database, pool }) =>
						Effect.promise(async () => {
							const user = {
								id: randomUUID(),
								email: "player@example.test",
							};
							await pool.query(
								`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT gen_random_uuid(), n::text, n::text || '@example.test', true, now(), now() FROM generate_series(1, 101) AS n`,
							);
							await pool.query(
								'INSERT INTO rate_limit ("user", "expiresAt", requests) SELECT id, statement_timestamp() - interval \'2 days\', 300 FROM auth."user"',
							);
							await pool.query(
								`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest(ARRAY[$1]::uuid[]) AS id`,
								[
									user.id,
								],
							);
							await Effect.runPromise(
								consumeUserRateLimitFx({
									database,
									user,
								}),
							);
							const rows = await database
								.selectFrom("rate_limit")
								.selectAll()
								.execute();
							expect(rows).toHaveLength(2);
							expect(rows.find((row) => row.user === user.id)?.requests).toBe(1);
							await Effect.runPromise(
								consumeUserRateLimitFx({
									database,
									user,
								}),
							);
							expect(
								await database.selectFrom("rate_limit").selectAll().execute(),
							).toHaveLength(2);
							await pool.query('DELETE FROM auth."user" WHERE id = $1', [
								user.id,
							]);
							expect(
								await database
									.selectFrom("rate_limit")
									.selectAll()
									.where("user", "=", user.id)
									.execute(),
							).toEqual([]);
						}),
					),
				),
			),
		);
	});

	it("fails closed when limiter persistence is unavailable", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool } = yield* createTestPostgresFx();
					yield* Effect.promise(() => pool.query("DROP TABLE rate_limit"));
					const result = yield* consumeUserRateLimitFx({
						database,
						user: {
							id: randomUUID(),
							email: "player@example.test",
						},
					}).pipe(Effect.result);
					expect(result).toMatchObject({
						_tag: "Failure",
						failure: {
							reason: "unavailable",
							retryAfter: 5,
						},
					});
				}),
			),
		);
	});
});
