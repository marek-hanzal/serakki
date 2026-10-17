import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import type { Database } from "~/database/type/Database";
import { consumePackCatalogRefreshLimitFx } from "~/pack-catalog/fx/consumePackCatalogRefreshLimitFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)(
	"Global public catalogue refresh budget",
	() => {
		it("admits one attempt across independent pools for five minutes without extending the window on rejection", async () => {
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
											}),
										}),
									}),
							),
							(db) => Effect.promise(() => db.destroy()),
						);
						const attempts = yield* Effect.all(
							Array.from(
								{
									length: 12,
								},
								(_, index) =>
									consumePackCatalogRefreshLimitFx(
										index % 2 === 0 ? database : second,
									),
							),
							{
								concurrency: "unbounded",
							},
						);
						expect(attempts.filter(Boolean)).toHaveLength(1);
						const { rows: before } = yield* Effect.promise(() =>
							pool.query('SELECT key, count, "lastRequest" FROM auth.rate'),
						);
						expect(before).toHaveLength(1);
						expect(before[0]).toMatchObject({
							key: "catalog/refresh",
							count: 1,
						});
						expect(yield* consumePackCatalogRefreshLimitFx(second)).toBe(false);
						expect(
							(yield* Effect.promise(() =>
								pool.query('SELECT key, count, "lastRequest" FROM auth.rate'),
							)).rows,
						).toEqual(before);
						// Exercise the persisted DB-clock boundary without sleeping or replacing SQL time.
						yield* Effect.promise(() =>
							pool.query(
								`UPDATE auth.rate SET "lastRequest" = floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint - 240000 WHERE key = 'catalog/refresh'`,
							),
						);
						expect(yield* consumePackCatalogRefreshLimitFx(database)).toBe(false);
						yield* Effect.promise(() =>
							pool.query(
								`UPDATE auth.rate SET "lastRequest" = floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint - 300001 WHERE key = 'catalog/refresh'`,
							),
						);
						expect(yield* consumePackCatalogRefreshLimitFx(second)).toBe(true);
						expect(yield* consumePackCatalogRefreshLimitFx(database)).toBe(false);
						yield* Effect.promise(() => pool.query("DROP TABLE auth.rate"));
						const unavailable = yield* consumePackCatalogRefreshLimitFx(database).pipe(
							Effect.result,
						);
						expect(unavailable._tag).toBe("Failure");
						if (unavailable._tag === "Failure")
							expect(unavailable.failure.reason).toBe("unavailable");
					}),
				),
			);
		});
	},
);
