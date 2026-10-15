import { Effect } from "effect";
import type { Pool, PoolClient } from "pg";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";

/** Project writes, idle admission and publication seeding share one database-owned boundary. */
export const withPostgresProjectTransactionFx = <A>({
	pool,
	operation,
	runFx,
}: {
	readonly pool: Pool;
	readonly operation: ProjectRepositoryOperation;
	readonly runFx: (client: PoolClient) => Effect.Effect<A, unknown>;
}): Effect.Effect<A, ProjectRepositoryError> =>
	Effect.uninterruptible(
		Effect.acquireUseRelease(
			Effect.tryPromise(() => pool.connect()),
			(client) =>
				Effect.gen(function* () {
					yield* Effect.tryPromise(() => client.query("BEGIN"));
					yield* Effect.tryPromise(() =>
						client.query("SELECT pg_advisory_xact_lock(721034861)"),
					);
					const value = yield* runFx(client);
					yield* Effect.tryPromise(() => client.query("COMMIT"));
					return value;
				}).pipe(
					Effect.onError(() =>
						Effect.tryPromise(() => client.query("ROLLBACK")).pipe(Effect.ignore),
					),
				),
			(client) => Effect.sync(() => client.release()),
		),
	).pipe(
		Effect.mapError((cause) =>
			cause instanceof ProjectRepositoryError
				? cause
				: new ProjectRepositoryError({
						operation,
						message: `PostgreSQL project operation failed: ${operation}.`,
						cause,
					}),
		),
	);
