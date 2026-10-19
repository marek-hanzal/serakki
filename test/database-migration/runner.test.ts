import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { Effect } from "effect";
import { sql } from "kysely";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import { migrations } from "~/database-migration/constant/migrations";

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

	it("locks before Auth DDL, admits concurrent processes and preserves rows on repeat", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, connectionString, pool } = yield* createTestPostgresFx({
						migrate: false,
					});
					const gate = yield* Effect.acquireRelease(
						Effect.tryPromise(() => pool.connect()),
						(client) => Effect.sync(() => client.release(true)),
					);
					const runs = yield* Effect.tryPromise(() =>
						(async () => {
							await gate.query(
								"SELECT pg_advisory_lock(hashtextextended('serakki-migration', 0))",
							);
							const pending = Promise.all([
								runRunnerFn(connectionString),
								runRunnerFn(connectionString),
							]);
							try {
								let waiting = 0;
								for (let attempt = 0; attempt < 200; attempt++) {
									const locks = await pool.query<{
										count: string;
									}>(
										"SELECT count(*) AS count FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())",
									);
									waiting = Number(locks.rows[0]?.count);
									if (waiting === 2) break;
									await setTimeout(10);
								}
								expect(waiting).toBe(2);
								const auth = await pool.query<{
									schema: string | null;
								}>("SELECT to_regnamespace('auth')::text AS schema");
								expect(auth.rows[0]?.schema).toBe(null);
							} finally {
								await gate.query(
									"SELECT pg_advisory_unlock(hashtextextended('serakki-migration', 0))",
								);
								await pending;
							}
							return await pending;
						})(),
					);
					expect(
						runs.every(({ stdout }) =>
							stdout.includes("Database migrations completed."),
						),
					).toBe(true);
					yield* Effect.tryPromise(() =>
						pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role) VALUES (gen_random_uuid(), 'Kept', 'kept@example.test', true, now(), now(), 'root')`,
						),
					);
					yield* Effect.tryPromise(() => runRunnerFn(connectionString));
					const row = yield* Effect.tryPromise(() =>
						pool.query<{
							role: string;
						}>(`SELECT role FROM auth."user" WHERE email = 'kept@example.test'`),
					);
					expect(row.rows[0]?.role).toBe("root");
					const history = yield* Effect.tryPromise(() =>
						sql<{
							count: string;
						}>`SELECT count(*) AS count FROM migration`.execute(database),
					);
					expect(history.rows[0]?.count).toBe(String(Object.keys(migrations).length));
				}),
			),
		);
	});

	it("rolls back interrupted Auth DDL and releases admission for the next run", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { connectionString, pool } = yield* createTestPostgresFx({
						migrate: false,
					});
					// Fail after the Auth user table was created, before application migrations start.
					yield* Effect.tryPromise(() =>
						pool.query(`
							CREATE FUNCTION fail_auth() RETURNS event_trigger LANGUAGE plpgsql AS $$
							BEGIN
								IF EXISTS (
									SELECT 1 FROM pg_event_trigger_ddl_commands() AS command
									JOIN pg_class AS relation ON relation.oid = command.objid
									WHERE command.schema_name = 'auth' AND relation.relname = 'session'
								) THEN RAISE EXCEPTION 'Injected Auth DDL failure'; END IF;
							END $$;
							CREATE EVENT TRIGGER fail_auth ON ddl_command_end
							WHEN TAG IN ('CREATE TABLE') EXECUTE FUNCTION fail_auth();
						`),
					);
					yield* Effect.tryPromise(() =>
						expect(runRunnerFn(connectionString)).rejects.toThrow(
							"Database migration failed",
						),
					);
					const interrupted = yield* Effect.tryPromise(() =>
						pool.query<{
							auth: string | null;
							history: string | null;
						}>(
							"SELECT to_regnamespace('auth')::text AS auth, to_regclass('migration')::text AS history",
						),
					);
					expect(interrupted.rows).toEqual([
						{
							auth: null,
							history: null,
						},
					]);
					yield* Effect.tryPromise(() =>
						pool.query("DROP EVENT TRIGGER fail_auth; DROP FUNCTION fail_auth()"),
					);
					const recovered = yield* Effect.tryPromise(() => runRunnerFn(connectionString));
					expect(recovered.stdout).toContain("Database migrations completed.");
				}),
			),
		);
	});

	it("exits nonzero, rolls back failed app DDL and resumes after the completed Auth phase", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { database, connectionString, pool } = yield* createTestPostgresFx({
						migrate: false,
					});
					// A conflicting target injects a failure midway through the current migration.
					yield* Effect.tryPromise(() =>
						pool.query("CREATE TABLE rate_limit (id text PRIMARY KEY)"),
					);
					yield* Effect.tryPromise(() =>
						expect(runRunnerFn(connectionString)).rejects.toThrow(
							"Database migration failed",
						),
					);
					const admission = yield* Effect.tryPromise(() =>
						pool.query<{
							relation: string | null;
						}>("SELECT to_regclass('user_terms')::text AS relation"),
					);
					expect(admission.rows[0]?.relation).toBe(null);
					const history = yield* Effect.tryPromise(() =>
						sql<{
							count: string;
						}>`SELECT count(*) AS count FROM migration`.execute(database),
					);
					expect(history.rows[0]?.count).toBe("0");
					const auth = yield* Effect.tryPromise(() =>
						pool.query<{
							relation: string | null;
						}>("SELECT to_regclass('auth.\"user\"')::text AS relation"),
					);
					expect(auth.rows[0]?.relation).toBe('auth."user"');
					yield* Effect.tryPromise(() => pool.query("DROP TABLE rate_limit"));
					yield* Effect.tryPromise(() => runRunnerFn(connectionString));
					const recovered = yield* Effect.tryPromise(() =>
						sql<{
							count: string;
						}>`SELECT count(*) AS count FROM migration`.execute(database),
					);
					expect(recovered.rows[0]?.count).toBe(String(Object.keys(migrations).length));
				}),
			),
		);
	});
});
