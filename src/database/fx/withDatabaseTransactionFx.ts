import { Cause, Effect, Exit } from "effect";
import type { Kysely, Transaction } from "kysely";
import type { Database } from "~/database/type/Database";

/** Kysely releases the pool client; Effect retains caller services, failure causes and accepted mutation lifetime. */
export const withDatabaseTransactionFx = <A, E, R>({
	database,
	runFx,
}: {
	readonly database: Kysely<Database>;
	readonly runFx: (transaction: Transaction<Database>) => Effect.Effect<A, E, R>;
}): Effect.Effect<A, unknown, R> =>
	Effect.uninterruptible(
		Effect.gen(function* () {
			const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<R>());
			return yield* Effect.tryPromise({
				try: () =>
					database.transaction().execute(async (transaction) => {
						const exit = await runPromiseFn(runFx(transaction).pipe(Effect.exit));
						if (Exit.isFailure(exit)) throw exit.cause;
						return exit.value;
					}),
				catch: (cause) => cause,
			}).pipe(
				Effect.catch((cause) =>
					Cause.isCause(cause) ? Effect.failCause(cause) : Effect.fail(cause),
				),
			);
		}),
	);
