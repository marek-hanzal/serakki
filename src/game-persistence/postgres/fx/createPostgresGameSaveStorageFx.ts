import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { Clock, Data, Effect, Result } from "effect";
import { sql, type Kysely, type Transaction } from "kysely";
import type { Database } from "~/database/type/Database";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { isGameSaveCheckpointDueFn } from "~/game-persistence/fn/isGameSaveCheckpointDueFn";

class PostgresGameSaveStorageError extends Data.TaggedError("PostgresGameSaveStorageError")<{
	readonly operation: string;
	readonly cause: unknown;
}> {}

/** One package lock serializes slot settlement; a later checkpoint failure preserves earlier replacements. */
export const createPostgresGameSaveStorageFx = Effect.fn("createPostgresGameSaveStorageFx")(
	function* ({ database }: { readonly database: Kysely<Database> }) {
		const transactionFx = <A>(
			operation: string,
			key: GameSaveStorage.Key,
			runFx: (transaction: Transaction<Database>) => Effect.Effect<A, unknown>,
		) =>
			withDatabaseTransactionFx({
				database,
				runFx: (transaction) =>
					Effect.gen(function* () {
						yield* Effect.try(() => IdSchema.parse(key.packageId));
						yield* Effect.tryPromise(() =>
							transaction
								.insertInto("save_package")
								.values({
									id: JSON.stringify(key.packageId),
								})
								.onConflict((conflict) => conflict.doNothing())
								.execute(),
						);
						yield* Effect.tryPromise(() =>
							transaction
								.selectFrom("save_package")
								.select("id")
								.where("id", "=", JSON.stringify(key.packageId))
								.forUpdate()
								.executeTakeFirstOrThrow(),
						);
						// A typed slot failure commits accepted earlier slots; defects still abort the transaction.
						return yield* runFx(transaction).pipe(Effect.result);
					}),
			}).pipe(
				Effect.flatMap((result) =>
					Result.isSuccess(result)
						? Effect.succeed(result.success)
						: Effect.fail(result.failure),
				),
				Effect.mapError(
					(cause) =>
						new PostgresGameSaveStorageError({
							operation,
							cause,
						}),
				),
			);
		const slotAttemptFx = <A>(
			transaction: Transaction<Database>,
			operation: Effect.Effect<A, unknown>,
		) =>
			Effect.gen(function* () {
				yield* Effect.tryPromise(() => sql`SAVEPOINT save_slot`.execute(transaction));
				const result = yield* operation.pipe(Effect.result);
				if (Result.isFailure(result))
					yield* Effect.tryPromise(() =>
						sql`ROLLBACK TO SAVEPOINT save_slot`.execute(transaction),
					);
				yield* Effect.tryPromise(() =>
					sql`RELEASE SAVEPOINT save_slot`.execute(transaction),
				);
				return yield* Result.isSuccess(result)
					? Effect.succeed(result.success)
					: Effect.fail(result.failure);
			});

		const listSlotsFx = (transaction: Transaction<Database>, key: GameSaveStorage.Key) =>
			slotAttemptFx(
				transaction,
				Effect.gen(function* () {
					const rows = yield* Effect.tryPromise(() =>
						transaction
							.selectFrom("save")
							.select([
								"slot",
								"savedAt",
							])
							.where("packageId", "=", JSON.stringify(key.packageId))
							.execute(),
					);
					return GameSaveSlotSchema.options.map((slot) => {
						const savedAt = rows.find((row) => row.slot === slot)?.savedAt;
						return {
							slot,
							savedAt: savedAt === undefined ? null : Number(savedAt),
						};
					});
				}),
			);
		const replaceFx = (
			transaction: Transaction<Database>,
			key: GameSaveStorage.Key,
			slot: GameSaveSlotSchema.Type,
			bytes: Uint8Array,
			nowMs: number,
		) =>
			slotAttemptFx(
				transaction,
				Effect.gen(function* () {
					yield* Effect.try(() => GameSaveSlotSchema.parse(slot));
					if (!(bytes instanceof Uint8Array))
						return yield* Effect.fail(new Error("Save content must be opaque bytes."));
					const content = Buffer.from(bytes);
					yield* Effect.tryPromise(() =>
						transaction
							.insertInto("save")
							.values({
								packageId: JSON.stringify(key.packageId),
								slot,
								savedAt: nowMs,
								bytes: content,
							})
							.onConflict((conflict) =>
								conflict
									.columns([
										"packageId",
										"slot",
									])
									.doUpdateSet({
										savedAt: nowMs,
										bytes: content,
									}),
							)
							.execute(),
					);
				}),
			);
		return {
			readFx: (key, slot = "current") =>
				transactionFx("read", key, (transaction) =>
					Effect.gen(function* () {
						yield* Effect.try(() => GameSaveSlotSchema.parse(slot));
						const row = yield* Effect.tryPromise(() =>
							transaction
								.selectFrom("save")
								.select("bytes")
								.where("packageId", "=", JSON.stringify(key.packageId))
								.where("slot", "=", slot)
								.executeTakeFirst(),
						);
						return row === undefined ? null : Uint8Array.from(row.bytes);
					}),
				),
			writeFx: (key, bytes, slot = "current") =>
				transactionFx("write", key, (transaction) =>
					Effect.gen(function* () {
						if (slot !== "current" && slot !== "manual")
							return yield* Effect.fail(
								new Error("Only current and manual save slots accept writes."),
							);
						const nowMs = yield* Clock.currentTimeMillis;
						yield* replaceFx(transaction, key, slot, bytes, nowMs);
						if (slot === "manual") return;
						const slots = yield* listSlotsFx(transaction, key);
						for (const { slot: checkpoint, savedAt } of slots) {
							if (
								isGameSaveCheckpointDueFn({
									slot: checkpoint,
									savedAt,
									nowMs,
								})
							)
								yield* replaceFx(transaction, key, checkpoint, bytes, nowMs);
						}
					}),
				),
			restoreFx: (key, bytes) =>
				transactionFx("restore", key, (transaction) =>
					Clock.currentTimeMillis.pipe(
						Effect.flatMap((nowMs) =>
							replaceFx(transaction, key, "current", bytes, nowMs),
						),
					),
				),
			clearFx: (key) =>
				transactionFx("clear", key, (transaction) =>
					Effect.tryPromise(() =>
						transaction
							.deleteFrom("save")
							.where("packageId", "=", JSON.stringify(key.packageId))
							.execute(),
					).pipe(Effect.asVoid),
				),
			listFx: (key) =>
				transactionFx("list", key, (transaction) => listSlotsFx(transaction, key)),
		} satisfies GameSaveStorage;
	},
);
