import { type GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { Data, Effect } from "effect";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { savesReadFn } from "~/game-persistence/serverfn/savesReadFn";
import { savesWriteFn } from "~/game-persistence/serverfn/savesWriteFn";
import { savesRestoreFn } from "~/game-persistence/serverfn/savesRestoreFn";
import { savesListFn } from "~/game-persistence/serverfn/savesListFn";
import { savesClearFn } from "~/game-persistence/serverfn/savesClearFn";
class HttpGameSaveStorageError extends Data.TaggedError("HttpGameSaveStorageError")<{
	readonly operation: "read" | "write" | "clear" | "list" | "restore";
	readonly cause: unknown;
}> {}

/** Reads borrow caller cancellation; issued mutations retain backend-owned settlement. */
export const createHttpGameSaveStorageFx = Effect.fn("createHttpGameSaveStorageFx")(
	(connection: BackendConnection) => {
		const requestFx = <A>(
			operation: HttpGameSaveStorageError["operation"],
			requestFn: (signal: AbortSignal) => Promise<A>,
		) =>
			connection.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise({
						try: requestFn,
						catch: (cause) =>
							new HttpGameSaveStorageError({
								operation,
								cause,
							}),
					}),
				),
			);
		return Effect.succeed({
			readFx: (key: GameSaveStorage.Key, slot?: GameSaveSlotSchema.Type) =>
				requestFx("read", (signal) =>
					savesReadFn({
						signal,
						data: {
							...key,
							slot,
						},
						fetch: connection.fetchFn,
					}),
				),
			writeFx: (key: GameSaveStorage.Key, bytes: Uint8Array, slot?: "current" | "manual") =>
				requestFx("write", () =>
					savesWriteFn({
						data: {
							...key,
							bytes: Uint8Array.from(bytes),
							slot,
						},
						fetch: connection.fetchFn,
					}),
				),
			restoreFx: (key, bytes) =>
				requestFx("restore", () =>
					savesRestoreFn({
						data: {
							...key,
							bytes: Uint8Array.from(bytes),
						},
						fetch: connection.fetchFn,
					}),
				),
			listFx: (key) =>
				requestFx("list", (signal) =>
					savesListFn({
						signal,
						data: key,
						fetch: connection.fetchFn,
					}),
				),
			clearFx: (key) =>
				requestFx("clear", () =>
					savesClearFn({
						data: key,
						fetch: connection.fetchFn,
					}),
				),
		} satisfies GameSaveStorage);
	},
);
