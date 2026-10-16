import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { describe, expect } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Stripe account identity", () => {
	it.effect(
		"rejects concurrent customer sharing and a second customer for the same account",
		() =>
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool } = yield* createTestPostgresFx();
					const users = [
						randomUUID(),
						randomUUID(),
					];
					yield* Effect.tryPromise(() =>
						pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest($1::uuid[]) AS id`,
							[
								users,
							],
						),
					);
					const results = yield* Effect.tryPromise(() =>
						Promise.allSettled(
							users.map((user) =>
								database
									.insertInto("stripe")
									.values({
										user,
										customer: "cus_shared",
									})
									.execute(),
							),
						),
					);
					expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
					expect(results.find(({ status }) => status === "rejected")).toMatchObject({
						status: "rejected",
						reason: {
							code: "23505",
						},
					});
					const binding = yield* Effect.tryPromise(() =>
						database.selectFrom("stripe").selectAll().executeTakeFirstOrThrow(),
					);
					yield* Effect.tryPromise(() =>
						expect(
							database
								.insertInto("stripe")
								.values({
									user: binding.user,
									customer: "cus_other",
								})
								.execute(),
						).rejects.toMatchObject({
							code: "23505",
						}),
					);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("stripe").selectAll().execute(),
						),
					).toEqual([
						binding,
					]);
				}),
			),
	);

	it.effect("rejects an absent Auth account and removes only the deleted account's binding", () =>
		Effect.scoped(
			Effect.gen(function* () {
				const { database, pool } = yield* createTestPostgresFx();
				const user = randomUUID();
				const other = randomUUID();
				yield* Effect.tryPromise(() =>
					expect(
						database
							.insertInto("stripe")
							.values({
								user,
								customer: "cus_deleted",
							})
							.execute(),
					).rejects.toMatchObject({
						code: "23503",
					}),
				);
				yield* Effect.tryPromise(() =>
					pool.query(
						`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest($1::uuid[]) AS id`,
						[
							[
								user,
								other,
							],
						],
					),
				);
				yield* Effect.tryPromise(() =>
					database
						.insertInto("stripe")
						.values([
							{
								user,
								customer: "cus_deleted",
							},
							{
								user: other,
								customer: "cus_kept",
							},
						])
						.execute(),
				);
				yield* Effect.tryPromise(() =>
					pool.query('DELETE FROM auth."user" WHERE id = $1', [
						user,
					]),
				);
				expect(
					yield* Effect.tryPromise(() =>
						database.selectFrom("stripe").selectAll().execute(),
					),
				).toEqual([
					{
						user: other,
						customer: "cus_kept",
					},
				]);
			}),
		),
	);
});
