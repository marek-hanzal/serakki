import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { getMigrations } from "better-auth/db/migration";
import { Effect } from "effect";
import { Migrator } from "kysely/migration";
import { describe, expect } from "vitest";
import { createAuthOptionsFn } from "~/authentication/fn/createAuthOptionsFn";
import { migrations } from "~/database-migration/constant/migrations";
import { migrateDatabaseFx } from "~/database-migration/fx/migrateDatabaseFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Stripe license history migration", () => {
	it.effect("upgrades the existing billing identity without resetting accounts or history", () =>
		Effect.scoped(
			Effect.gen(function* () {
				const { database, pool } = yield* createTestPostgresFx({
					migrate: false,
				});
				const user = randomUUID();
				yield* Effect.tryPromise(async () => {
					const auth = await getMigrations(
						createAuthOptionsFn({
							database,
						}),
					);
					await auth.runMigrations();
					const baseline = new Migrator({
						db: database,
						migrationTableSchema: "public",
						migrationTableName: "migration",
						migrationLockTableName: "migration_lock",
						provider: {
							getMigrations: async () => migrations,
						},
					});
					const { error } = await baseline.migrateTo("0003-stripe");
					if (error !== undefined) throw error;
					await pool.query(
						`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role) VALUES ($1, 'Kept', 'kept@example.test', true, now(), now(), 'root,user')`,
						[
							user,
						],
					);
					await database
						.insertInto("stripe")
						.values({
							user,
							customer: "cus_kept",
						})
						.execute();
				});
				expect(yield* migrateDatabaseFx(database)).toEqual([
					{
						migrationName: "0004-stripe-license",
						direction: "Up",
						status: "Success",
					},
				]);
				yield* Effect.tryPromise(() =>
					database
						.insertInto("stripe_license")
						.values({
							customer: "cus_kept",
							product: "prod_external",
							license: "not-in-our-catalogue",
							state: "hold",
						})
						.execute(),
				);
				expect(yield* migrateDatabaseFx(database)).toEqual([]);
				const retained = yield* Effect.tryPromise(() =>
					pool.query<{
						role: string;
						license: string;
					}>(
						`SELECT u.role, l.license FROM auth."user" AS u JOIN stripe AS s ON s."user" = u.id JOIN stripe_license AS l ON l.customer = s.customer WHERE u.id = $1`,
						[
							user,
						],
					),
				);
				expect(retained.rows).toEqual([
					{
						role: "root,user",
						license: "not-in-our-catalogue",
					},
				]);
			}),
		),
	);

	it.effect(
		"retains unknown-code outcomes and requires an explicit code before account-scoped cleanup",
		() =>
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool } = yield* createTestPostgresFx();
					const user = randomUUID();
					const other = randomUUID();
					yield* Effect.tryPromise(async () => {
						await pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest($1::uuid[]) AS id`,
							[
								[
									user,
									other,
								],
							],
						);
						await database
							.insertInto("stripe")
							.values([
								{
									user,
									customer: "cus_deleted",
								},
								{
									user: other,
									customer: "cus_retained",
								},
							])
							.execute();
						// Raw SQL must not silently bypass the writer's required diagnostic code.
						await expect(
							pool.query(
								`INSERT INTO stripe_license (customer, product, state) VALUES ('cus_deleted', 'prod_unmapped', 'active')`,
							),
						).rejects.toMatchObject({
							code: "23502",
							column: "license",
						});
						await database
							.insertInto("stripe_license")
							.values({
								customer: "cus_deleted",
								product: "prod_unmapped",
								license: "typo-in-license",
								state: "active",
							})
							.execute();
						await database
							.insertInto("stripe_license")
							.values({
								customer: "cus_deleted",
								product: "prod_unmapped",
								license: "unknown",
								state: "inactive",
							})
							.execute();
						await database
							.insertInto("stripe_license")
							.values({
								customer: "cus_retained",
								product: "prod_other",
								license: "another-unknown-code",
								state: "active",
							})
							.execute();
					});
					const history = yield* Effect.tryPromise(() =>
						database
							.selectFrom("stripe_license")
							.select([
								"license",
								"state",
							])
							.where("customer", "=", "cus_deleted")
							.orderBy("at", "desc")
							.execute(),
					);
					expect(history).toEqual([
						{
							license: "unknown",
							state: "inactive",
						},
						{
							license: "typo-in-license",
							state: "active",
						},
					]);
					yield* Effect.tryPromise(() =>
						pool.query('DELETE FROM auth."user" WHERE id = $1', [
							user,
						]),
					);
					expect(
						yield* Effect.tryPromise(() =>
							database
								.selectFrom("stripe_license")
								.select([
									"customer",
									"license",
								])
								.execute(),
						),
					).toEqual([
						{
							customer: "cus_retained",
							license: "another-unknown-code",
						},
					]);
				}),
			),
	);
});
