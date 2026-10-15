import { Cause, Clock, Effect, Exit, Result } from "effect";
import { Kysely, PostgresDialect, type PostgresCursor, type PostgresQueryResult } from "kysely";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import { createPostgresGameSaveStorageFx } from "~/game-persistence/postgres/fx/createPostgresGameSaveStorageFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { withPostgresProjectTransactionFx } from "~/project-authoring/postgres/fx/withPostgresProjectTransactionFx";

const createFailingPostgresFn = (failures: readonly string[]) => {
	const statements: string[] = [];
	const releaseFn = vi.fn();
	function queryFn<Row>(
		statement: string,
		parameters: readonly unknown[],
	): Promise<PostgresQueryResult<Row>>;
	function queryFn<Row>(cursor: PostgresCursor<Row>): PostgresCursor<Row>;
	function queryFn<Row>(
		statement: string | PostgresCursor<Row>,
	): Promise<PostgresQueryResult<Row>> | PostgresCursor<Row> {
		if (typeof statement !== "string") return statement;
		statements.push(statement);
		if (failures.includes(statement)) return Promise.reject(new Error(`Failed ${statement}`));
		return Promise.resolve({
			command: "SELECT",
			rowCount: 0,
			rows: [],
		});
	}
	const client = {
		query: queryFn,
		release: releaseFn,
	};
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: {
				options: {},
				connect: async () => client,
				end: async () => undefined,
			},
		}),
	});
	return {
		database,
		statements,
		releaseFn,
	};
};

const projectFx = (database: Kysely<Database>): Effect.Effect<unknown, unknown> =>
	withPostgresProjectTransactionFx({
		database,
		operation: "await-idle",
		runFx: () => Effect.void,
	});
const saveFx = (database: Kysely<Database>): Effect.Effect<unknown, unknown> =>
	Effect.gen(function* () {
		const storage = yield* createPostgresGameSaveStorageFx({
			database,
		});
		return yield* storage.listFx({
			packageId: "release",
		});
	});

describe("PostgreSQL transaction connection ownership", () => {
	it.each([
		projectFx,
		saveFx,
	])("releases its pool client when BEGIN fails", async (runFx) => {
		const { database, statements, releaseFn } = createFailingPostgresFn([
			"begin",
		]);
		try {
			const result = await Effect.runPromise(runFx(database).pipe(Effect.result));
			expect(Result.isFailure(result)).toBe(true);
			expect(statements).toEqual([
				"begin",
			]);
			expect(releaseFn).toHaveBeenCalledOnce();
		} finally {
			await database.destroy();
		}
	});

	it.each([
		projectFx,
		saveFx,
	])("releases its pool client when ROLLBACK itself fails", async (runFx) => {
		const failure =
			runFx === projectFx
				? "SELECT pg_advisory_xact_lock(721034861)"
				: 'insert into "save_package" ("id") values ($1) on conflict do nothing';
		const { database, statements, releaseFn } = createFailingPostgresFn([
			failure,
			"rollback",
		]);
		try {
			const result = await Effect.runPromise(runFx(database).pipe(Effect.result));
			expect(Result.isFailure(result)).toBe(true);
			expect(statements).toEqual([
				"begin",
				failure,
				"rollback",
			]);
			expect(releaseFn).toHaveBeenCalledOnce();
		} finally {
			await database.destroy();
		}
	});

	it("retains typed project failure and injected Clock across the transaction callback", async () => {
		const { database, statements, releaseFn } = createFailingPostgresFn([]);
		const failure = new ProjectRepositoryError({
			operation: "create-project",
			message: "Rejected",
		});
		try {
			await Effect.runPromise(
				Effect.gen(function* () {
					const clock = yield* Clock.Clock;
					const operation = withPostgresProjectTransactionFx({
						database,
						operation: "create-project",
						runFx: () =>
							Effect.gen(function* () {
								expect(yield* Clock.currentTimeMillis).toBe(12345);
								return yield* Effect.fail(failure);
							}),
					}).pipe(
						Effect.provideService(Clock.Clock, {
							...clock,
							currentTimeMillis: Effect.succeed(12345),
							currentTimeMillisUnsafe: () => 12345,
						}),
					);
					const result = yield* operation.pipe(Effect.result);
					expect(Result.isFailure(result) && result.failure === failure).toBe(true);
				}),
			);
			expect(statements.at(-1)).toBe("rollback");
			expect(releaseFn).toHaveBeenCalledOnce();
		} finally {
			await database.destroy();
		}
	});

	it("keeps a project defect as a defect after rollback and releases the client", async () => {
		const { database, releaseFn } = createFailingPostgresFn([]);
		const defect = new Error("Invariant failed");
		try {
			const exit = await Effect.runPromise(
				withPostgresProjectTransactionFx({
					database,
					operation: "create-project",
					runFx: () => Effect.die(defect),
				}).pipe(Effect.exit),
			);
			expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
			expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toBe(defect);
			expect(releaseFn).toHaveBeenCalledOnce();
		} finally {
			await database.destroy();
		}
	});
});
