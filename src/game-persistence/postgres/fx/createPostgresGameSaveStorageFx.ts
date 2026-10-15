import { Clock, Data, Effect, Result } from "effect";
import type { Pool, PoolClient } from "pg";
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
	function* ({ pool }: { readonly pool: Pool }) {
		const queryFx = <Row extends Record<string, unknown>>(
			client: Pool | PoolClient,
			sql: string,
			values: unknown[] = [],
		) => Effect.tryPromise(() => client.query<Row>(sql, values));
		const transactionFx = <A>(
			operation: string,
			key: GameSaveStorage.Key | undefined,
			runFx: (client: PoolClient) => Effect.Effect<A, unknown>,
		) =>
			Effect.uninterruptible(
				Effect.acquireUseRelease(
					Effect.tryPromise(() => pool.connect()),
					(client) =>
						Effect.gen(function* () {
							yield* queryFx(client, "BEGIN");
							if (key === undefined) {
								yield* queryFx(client, "SELECT pg_advisory_xact_lock(721034862)");
							} else {
								yield* Effect.try(() => IdSchema.parse(key.packageId));
								yield* queryFx(
									client,
									"INSERT INTO serakki_save_packages (package_id) VALUES ($1) ON CONFLICT DO NOTHING",
									[
										JSON.stringify(key.packageId),
									],
								);
								yield* queryFx(
									client,
									"SELECT package_id FROM serakki_save_packages WHERE package_id = $1 FOR UPDATE",
									[
										JSON.stringify(key.packageId),
									],
								);
							}
							const result = yield* runFx(client).pipe(Effect.result);
							yield* queryFx(client, "COMMIT");
							return result;
						}).pipe(
							Effect.onError(() => queryFx(client, "ROLLBACK").pipe(Effect.ignore)),
						),
					(client) => Effect.sync(() => client.release()),
				),
			).pipe(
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
		yield* transactionFx("initialize", undefined, (client) =>
			queryFx(
				client,
				`
		CREATE TABLE IF NOT EXISTS serakki_save_packages (package_id text PRIMARY KEY);
		CREATE TABLE IF NOT EXISTS serakki_save_slots (package_id text NOT NULL REFERENCES serakki_save_packages(package_id), slot text NOT NULL, saved_at bigint NOT NULL, bytes bytea NOT NULL, PRIMARY KEY(package_id, slot));
	`,
			).pipe(Effect.asVoid),
		);
		const slotAttemptFx = <A>(client: PoolClient, operation: Effect.Effect<A, unknown>) =>
			Effect.gen(function* () {
				yield* queryFx(client, "SAVEPOINT save_slot");
				const result = yield* operation.pipe(Effect.result);
				if (Result.isFailure(result))
					yield* queryFx(client, "ROLLBACK TO SAVEPOINT save_slot");
				yield* queryFx(client, "RELEASE SAVEPOINT save_slot");
				return yield* Result.isSuccess(result)
					? Effect.succeed(result.success)
					: Effect.fail(result.failure);
			});

		const listSlotsFx = (client: PoolClient, key: GameSaveStorage.Key) =>
			slotAttemptFx(
				client,
				Effect.gen(function* () {
					const result = yield* queryFx<{
						slot: string;
						saved_at: string;
					}>(
						client,
						"SELECT slot, saved_at FROM serakki_save_slots WHERE package_id = $1",
						[
							JSON.stringify(key.packageId),
						],
					);
					return GameSaveSlotSchema.options.map((slot) => ({
						slot,
						savedAt:
							result.rows.find((row) => row.slot === slot)?.saved_at === undefined
								? null
								: Number(result.rows.find((row) => row.slot === slot)?.saved_at),
					}));
				}),
			);
		const replaceFx = (
			client: PoolClient,
			key: GameSaveStorage.Key,
			slot: GameSaveSlotSchema.Type,
			bytes: Uint8Array,
			nowMs: number,
		) =>
			slotAttemptFx(
				client,
				Effect.gen(function* () {
					yield* Effect.try(() => GameSaveSlotSchema.parse(slot));
					if (!(bytes instanceof Uint8Array))
						return yield* Effect.fail(new Error("Save content must be opaque bytes."));
					yield* queryFx(
						client,
						"INSERT INTO serakki_save_slots (package_id, slot, saved_at, bytes) VALUES ($1,$2,$3,$4) ON CONFLICT (package_id,slot) DO UPDATE SET saved_at = EXCLUDED.saved_at, bytes = EXCLUDED.bytes",
						[
							JSON.stringify(key.packageId),
							slot,
							nowMs,
							Buffer.from(bytes),
						],
					);
				}),
			);
		return {
			readFx: (key, slot = "current") =>
				transactionFx("read", key, (client) =>
					Effect.gen(function* () {
						yield* Effect.try(() => GameSaveSlotSchema.parse(slot));
						const result = yield* queryFx<{
							bytes: Buffer;
						}>(
							client,
							"SELECT bytes FROM serakki_save_slots WHERE package_id = $1 AND slot = $2",
							[
								JSON.stringify(key.packageId),
								slot,
							],
						);
						const row = result.rows[0];
						return row === undefined ? null : Uint8Array.from(row.bytes);
					}),
				),
			writeFx: (key, bytes, slot = "current") =>
				transactionFx("write", key, (client) =>
					Effect.gen(function* () {
						if (slot !== "current" && slot !== "manual")
							return yield* Effect.fail(
								new Error("Only current and manual save slots accept writes."),
							);
						const nowMs = yield* Clock.currentTimeMillis;
						yield* replaceFx(client, key, slot, bytes, nowMs);
						if (slot === "manual") return;
						const slots = yield* listSlotsFx(client, key);
						for (const { slot: checkpoint, savedAt } of slots) {
							if (
								isGameSaveCheckpointDueFn({
									slot: checkpoint,
									savedAt,
									nowMs,
								})
							)
								yield* replaceFx(client, key, checkpoint, bytes, nowMs);
						}
					}),
				),
			restoreFx: (key, bytes) =>
				transactionFx("restore", key, (client) =>
					Clock.currentTimeMillis.pipe(
						Effect.flatMap((nowMs) => replaceFx(client, key, "current", bytes, nowMs)),
					),
				),
			clearFx: (key) =>
				transactionFx("clear", key, (client) =>
					queryFx(client, "DELETE FROM serakki_save_slots WHERE package_id = $1", [
						JSON.stringify(key.packageId),
					]).pipe(Effect.asVoid),
				),
			listFx: (key) => transactionFx("list", key, (client) => listSlotsFx(client, key)),
		} satisfies GameSaveStorage;
	},
);
