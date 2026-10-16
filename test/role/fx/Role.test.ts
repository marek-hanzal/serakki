import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { migrateDatabaseFx } from "~/database-migration/fx/migrateDatabaseFx";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import { readUserRolesFx } from "~/role/fx/readUserRolesFx";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { createAuthOptionsFn } from "~/authentication/fn/createAuthOptionsFn";
import { getMigrations } from "better-auth/db/migration";

const createFixtureFx = Effect.gen(function* () {
	const connection = yield* createTestPostgresFx({
		migrate: false,
	});
	const user = yield* Effect.sync(randomUUID);
	const other = yield* Effect.sync(randomUUID);
	yield* Effect.tryPromise(async () => {
		const auth = await getMigrations(
			createAuthOptionsFn({
				database: connection.database,
			}),
		);
		await auth.runMigrations();
	});
	yield* Effect.tryPromise(() =>
		connection.pool.query(
			`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest(ARRAY[$1, $2]::uuid[]) AS id`,
			[
				user,
				other,
			],
		),
	);
	// Accounts already exist when seeds run; role preparation must not promote them.
	yield* migrateDatabaseFx(connection.database);
	return {
		...connection,
		user,
		other,
	};
});

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("Hosted role grants", () => {
	it("reads only current explicit memberships, isolates users and makes concurrent assignment retries idempotent", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, user, other } = yield* createFixtureFx;
					const readFx = readUserRolesFx({
						database,
						user,
					});
					expect(yield* readFx).toEqual([]);
					expect(
						yield* readUserRolesFx({
							database,
							user: other,
						}),
					).toEqual([]);
					const rootFx = assignRoleFx({
						database,
						grant: {
							user,
							role: "root",
						},
					});
					yield* Effect.all(
						[
							assignRoleFx({
								database,
								grant: {
									user,
									role: "user",
								},
							}),
							assignRoleFx({
								database,
								grant: {
									user: other,
									role: "user",
								},
							}),
							rootFx,
							rootFx,
						],
						{
							concurrency: "unbounded",
						},
					);
					expect(yield* readFx).toEqual([
						"root",
						"user",
					]);
					expect(
						yield* readUserRolesFx({
							database,
							user: other,
						}),
					).toEqual([
						"user",
					]);
					yield* Effect.tryPromise(() =>
						database
							.deleteFrom("user_role")
							.where("user", "=", user)
							.where("role", "=", JSON.stringify("root"))
							.execute(),
					);
					expect(yield* readFx).toEqual([
						"user",
					]);
				}),
			),
		);
	});

	it("enforces membership integrity and removes only a deleted Auth user's roles", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool, user, other } = yield* createFixtureFx;
					const root = JSON.stringify("root");
					const catalog = yield* Effect.tryPromise(() =>
						database.selectFrom("role").selectAll().orderBy("id").execute(),
					);
					yield* Effect.tryPromise(async () => {
						await expect(
							pool.query('INSERT INTO user_role ("user", role) VALUES ($1, $2)', [
								randomUUID(),
								root,
							]),
						).rejects.toMatchObject({
							code: "23503",
						});
						await expect(
							pool.query('INSERT INTO user_role ("user", role) VALUES ($1, $2)', [
								user,
								JSON.stringify("missing"),
							]),
						).rejects.toMatchObject({
							code: "23503",
						});
					});
					yield* assignRoleFx({
						database,
						grant: {
							user,
							role: "root",
						},
					});
					yield* assignRoleFx({
						database,
						grant: {
							user: other,
							role: "user",
						},
					});
					yield* Effect.tryPromise(async () => {
						await expect(
							pool.query('INSERT INTO user_role ("user", role) VALUES ($1, $2)', [
								user,
								root,
							]),
						).rejects.toMatchObject({
							code: "23505",
						});
						await expect(
							pool.query("DELETE FROM role WHERE id = $1", [
								root,
							]),
						).rejects.toMatchObject({
							code: "23503",
						});
						await pool.query('DELETE FROM auth."user" WHERE id = $1', [
							user,
						]);
					});
					expect(
						yield* readUserRolesFx({
							database,
							user,
						}),
					).toEqual([]);
					expect(
						yield* readUserRolesFx({
							database,
							user: other,
						}),
					).toEqual([
						"user",
					]);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("role").selectAll().orderBy("id").execute(),
						),
					).toEqual(catalog);
				}),
			),
		);
	});
});
