import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { Effect } from "effect";
import { sql, type Kysely, type Transaction } from "kysely";
import type { Database } from "~/database/type/Database";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";

/** Project writes, idle admission and publication seeding share one database-owned boundary. */
export const withPostgresProjectTransactionFx = <A>({
	database,
	operation,
	runFx,
}: {
	readonly database: Kysely<Database>;
	readonly operation: ProjectRepositoryOperation;
	readonly runFx: (transaction: Transaction<Database>) => Effect.Effect<A, unknown>;
}): Effect.Effect<A, ProjectRepositoryError> =>
	withDatabaseTransactionFx({
		database,
		runFx: (transaction) =>
			Effect.gen(function* () {
				yield* Effect.tryPromise(() =>
					sql`SELECT pg_advisory_xact_lock(721034861)`.execute(transaction),
				);
				return yield* runFx(transaction);
			}),
	}).pipe(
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
