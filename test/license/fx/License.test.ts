import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { describe, expect } from "vitest";
import { assignLicenseFx } from "~/license/fx/assignLicenseFx";
import { readUserLicenseGrantsFx } from "~/license/fx/readUserLicenseGrantsFx";
import { readUserLicensesFx } from "~/license/fx/readUserLicensesFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

const createFixtureFx = Effect.gen(function* () {
	const connection = yield* createTestPostgresFx();
	const user = yield* Effect.sync(randomUUID);
	const other = yield* Effect.sync(randomUUID);
	yield* Effect.tryPromise(() =>
		connection.pool.query('INSERT INTO neon_auth."user" (id) VALUES ($1), ($2)', [
			user,
			other,
		]),
	);
	return {
		...connection,
		user,
		other,
	};
});

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Hosted license grants", () => {
	it.effect(
		"reads all exact-user windows while active access includes their start and excludes their end",
		() =>
			Effect.scoped(
				Effect.gen(function* () {
					const { database, user, other } = yield* createFixtureFx;
					yield* Effect.tryPromise(() =>
						database
							.insertInto("license")
							.values([
								{
									id: JSON.stringify("permanent"),
								},
								{
									id: JSON.stringify("window"),
								},
								{
									id: JSON.stringify("until"),
								},
								{
									id: JSON.stringify("later"),
								},
								{
									id: JSON.stringify("other"),
								},
							])
							.execute(),
					);
					for (const grant of [
						{
							user,
							license: "permanent",
						},
						{
							user,
							license: "window",
							from: new Date(1_000),
							to: new Date(2_000),
						},
						{
							user,
							license: "until",
							from: null,
							to: new Date(1_000),
						},
						{
							user,
							license: "later",
							from: new Date(2_000),
							to: null,
						},
						{
							user: other,
							license: "other",
							from: null,
							to: null,
						},
					])
						yield* assignLicenseFx({
							database,
							grant,
						});
					const readFx = readUserLicensesFx({
						database,
						user,
					});
					yield* TestClock.setTime(999);
					expect(yield* readFx).toEqual([
						"permanent",
						"until",
					]);
					yield* TestClock.setTime(1_000);
					expect(
						yield* readUserLicenseGrantsFx({
							database,
							user,
						}),
					).toEqual([
						{
							license: "later",
							from: new Date(2_000),
							to: null,
						},
						{
							license: "permanent",
							from: null,
							to: null,
						},
						{
							license: "until",
							from: null,
							to: new Date(1_000),
						},
						{
							license: "window",
							from: new Date(1_000),
							to: new Date(2_000),
						},
					]);
					expect(yield* readFx).toEqual([
						"permanent",
						"window",
					]);
					yield* TestClock.setTime(2_000);
					expect(yield* readFx).toEqual([
						"later",
						"permanent",
					]);
					// Reusing the Effect must query authoritative rows again, without a grant cache.
					yield* Effect.tryPromise(() =>
						database.deleteFrom("user_license").where("user", "=", user).execute(),
					);
					expect(yield* readFx).toEqual([]);
				}),
			),
	);

	it.effect(
		"replaces one grant's complete window and preserves it when a replacement is invalid",
		() =>
			Effect.scoped(
				Effect.gen(function* () {
					const { database, user } = yield* createFixtureFx;
					const license = "pack\0\ud800";
					yield* Effect.tryPromise(() =>
						database
							.insertInto("license")
							.values({
								id: JSON.stringify(license),
							})
							.execute(),
					);
					yield* assignLicenseFx({
						database,
						grant: {
							user,
							license,
							from: null,
							to: null,
						},
					});
					yield* assignLicenseFx({
						database,
						grant: {
							user,
							license,
							from: new Date(1_000),
							to: new Date(2_000),
						},
					});
					const before = yield* Effect.tryPromise(() =>
						database.selectFrom("user_license").selectAll().execute(),
					);
					expect(before).toHaveLength(1);
					expect(before[0]).toMatchObject({
						from: new Date(1_000),
						to: new Date(2_000),
					});
					expect(
						yield* readUserLicenseGrantsFx({
							database,
							user,
						}),
					).toEqual([
						{
							license,
							from: new Date(1_000),
							to: new Date(2_000),
						},
					]);
					const invalid = yield* assignLicenseFx({
						database,
						grant: {
							user,
							license,
							from: new Date(2_000),
							to: new Date(1_000),
						},
					}).pipe(Effect.exit);
					expect(invalid._tag).toBe("Failure");
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("user_license").selectAll().execute(),
						),
					).toEqual(before);
					yield* TestClock.setTime(1_000);
					expect(
						yield* readUserLicensesFx({
							database,
							user,
						}),
					).toEqual([
						license,
					]);
				}),
			),
	);

	it.effect(
		"enforces the user/resource references, unique assignment and nonempty interval in PostgreSQL",
		() =>
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool, user } = yield* createFixtureFx;
					const license = JSON.stringify("resource");
					yield* Effect.tryPromise(() =>
						database
							.insertInto("license")
							.values({
								id: license,
							})
							.execute(),
					);
					yield* Effect.tryPromise(async () => {
						await expect(
							pool.query(
								'INSERT INTO user_license ("user", license) VALUES ($1, $2)',
								[
									randomUUID(),
									license,
								],
							),
						).rejects.toMatchObject({
							code: "23503",
						});
						await expect(
							pool.query(
								'INSERT INTO user_license ("user", license) VALUES ($1, $2)',
								[
									user,
									JSON.stringify("missing"),
								],
							),
						).rejects.toMatchObject({
							code: "23503",
						});
						for (const to of [
							new Date(1_000),
							new Date(999),
						])
							await expect(
								pool.query(
									'INSERT INTO user_license ("user", license, "from", "to") VALUES ($1, $2, $3, $4)',
									[
										user,
										license,
										new Date(1_000),
										to,
									],
								),
							).rejects.toMatchObject({
								code: "23514",
							});
						await pool.query(
							'INSERT INTO user_license ("user", license) VALUES ($1, $2)',
							[
								user,
								license,
							],
						);
						await expect(
							pool.query(
								'INSERT INTO user_license ("user", license) VALUES ($1, $2)',
								[
									user,
									license,
								],
							),
						).rejects.toMatchObject({
							code: "23505",
						});
						await expect(
							pool.query("DELETE FROM license WHERE id = $1", [
								license,
							]),
						).rejects.toMatchObject({
							code: "23503",
						});
					});
				}),
			),
	);

	it.effect("removes only a deleted Auth user's grants and retains the resource catalog", () =>
		Effect.scoped(
			Effect.gen(function* () {
				const { database, pool, user, other } = yield* createFixtureFx;
				yield* Effect.tryPromise(() =>
					database
						.insertInto("license")
						.values({
							id: JSON.stringify("resource"),
						})
						.execute(),
				);
				const catalog = yield* Effect.tryPromise(() =>
					database.selectFrom("license").selectAll().orderBy("id").execute(),
				);
				for (const owner of [
					user,
					other,
				])
					yield* assignLicenseFx({
						database,
						grant: {
							user: owner,
							license: "resource",
							from: null,
							to: null,
						},
					});
				yield* Effect.tryPromise(() =>
					pool.query('DELETE FROM neon_auth."user" WHERE id = $1', [
						user,
					]),
				);
				expect(
					yield* readUserLicensesFx({
						database,
						user,
					}),
				).toEqual([]);
				expect(
					yield* readUserLicensesFx({
						database,
						user: other,
					}),
				).toEqual([
					"resource",
				]);
				expect(
					yield* Effect.tryPromise(() =>
						database.selectFrom("license").selectAll().orderBy("id").execute(),
					),
				).toEqual(catalog);
			}),
		),
	);
});
