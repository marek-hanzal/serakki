import { Effect } from "effect";
import { Migrator } from "kysely/migration";
import { describe, expect, it } from "vitest";
import { migrateDatabaseFx } from "~/database-migration/fx/migrateDatabaseFx";
import { TablesMigration } from "~/database-migration/migration/0000-tables";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("License schema upgrade", () => {
	it("upgrades an applied baseline once and retains existing application data", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, schema } = yield* createTestPostgresFx({
						migrate: false,
					});
					const baseline = new Migrator({
						db: database,
						migrationTableSchema: schema,
						migrationTableName: "migration",
						migrationLockTableName: "migration_lock",
						provider: {
							getMigrations: async () => ({
								"0000-tables": TablesMigration,
							}),
						},
					});
					const initial = yield* Effect.tryPromise(() => baseline.migrateToLatest());
					expect(initial.error).toBeUndefined();
					yield* Effect.tryPromise(() =>
						database
							.insertInto("project")
							.values({
								id: JSON.stringify("kept"),
								state: "existing state",
								descriptor: "existing descriptor",
							})
							.execute(),
					);
					const first = yield* migrateDatabaseFx(database);
					expect(first.map((result) => result.migrationName)).toEqual([
						"0001-license",
						"0002-license-seed",
						"0003-role",
						"0004-role-seed",
						"0005-user-terms",
					]);
					expect(yield* migrateDatabaseFx(database)).toEqual([]);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("project").selectAll().execute(),
						),
					).toEqual([
						{
							id: JSON.stringify("kept"),
							state: "existing state",
							descriptor: "existing descriptor",
						},
					]);
				}),
			),
		);
	});
});
