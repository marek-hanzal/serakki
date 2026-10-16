import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import { sql } from "kysely";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

const execFileFn = promisify(execFile);
let directory: string;
const runRunnerFn = (connectionString: string) =>
	execFileFn(
		process.execPath,
		[
			join(directory, "migrate.mjs"),
		],
		{
			env: {
				...process.env,
				DATABASE_URL: connectionString,
			},
			timeout: 10_000,
		},
	);

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("compiled SQL migration runner", () => {
	beforeAll(async () => {
		directory = await mkdtemp(join(tmpdir(), "serakki-migration-runner-"));
		await build({
			configFile: resolve("src/application-build/config/MigrationViteConfig.ts"),
			logLevel: "silent",
			build: {
				outDir: directory,
				emptyOutDir: true,
			},
		});
	});
	afterAll(async () => {
		if (directory)
			await rm(directory, {
				recursive: true,
				force: true,
			});
	});

	it("admits migrations under concurrent processes and preserves rows on repeat", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, connectionString } = yield* createTestPostgresFx({
						migrate: false,
					});
					const runs = yield* Effect.tryPromise(() =>
						Promise.all([
							runRunnerFn(connectionString),
							runRunnerFn(connectionString),
						]),
					);
					expect(
						runs.every(({ stdout }) =>
							stdout.includes("Database migrations completed."),
						),
					).toBe(true);
					yield* Effect.tryPromise(() =>
						database
							.insertInto("project")
							.values({
								id: JSON.stringify("kept"),
								state: "opaque retained snapshot",
								descriptor: "opaque descriptor",
							})
							.execute(),
					);
					yield* Effect.tryPromise(() => runRunnerFn(connectionString));
					const row = yield* Effect.tryPromise(() =>
						database
							.selectFrom("project")
							.select("state")
							.where("id", "=", JSON.stringify("kept"))
							.executeTakeFirstOrThrow(),
					);
					expect(row.state).toBe("opaque retained snapshot");
					const history = yield* Effect.tryPromise(() =>
						sql<{
							count: string;
						}>`SELECT count(*) AS count FROM migration`.execute(database),
					);
					expect(history.rows[0]?.count).toBe("6");
				}),
			),
		);
	});

	it("exits nonzero and rolls back the baseline when an intermediate DDL statement fails", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, connectionString, pool } = yield* createTestPostgresFx({
						migrate: false,
					});
					// A conflicting target injects a failure midway through the current migration.
					yield* Effect.tryPromise(() =>
						pool.query("CREATE TABLE save_package (id text PRIMARY KEY)"),
					);
					yield* Effect.tryPromise(() =>
						expect(runRunnerFn(connectionString)).rejects.toThrow(
							"Database migration failed",
						),
					);
					const admission = yield* Effect.tryPromise(() =>
						pool.query<{
							relation: string | null;
						}>("SELECT to_regclass('project')::text AS relation"),
					);
					expect(admission.rows[0]?.relation).toBe(null);
					const history = yield* Effect.tryPromise(() =>
						sql<{
							count: string;
						}>`SELECT count(*) AS count FROM migration`.execute(database),
					);
					expect(history.rows[0]?.count).toBe("0");
				}),
			),
		);
	});
});
