import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { Data, Effect } from "effect";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
class GameSaveStorageError extends Data.TaggedError("GameSaveStorageError")<{
	readonly operation: "read" | "write" | "clear" | "list" | "restore";
	readonly cause: unknown;
}> {}
/** Provides opaque callback save storage to higher-level tests. */
export const createTestGameSaveStorageFx = Effect.fn("createTestGameSaveStorageFx")(
	(readApiFn: () => TestRendererApi.Api["save"]) => {
		const requestFx = <A>(
			operation: GameSaveStorageError["operation"],
			requestFn: () => Promise<A>,
		) =>
			Effect.tryPromise({
				try: requestFn,
				catch: (cause) =>
					new GameSaveStorageError({
						operation,
						cause,
					}),
			});
		return Effect.succeed({
			readFx: (key: GameSaveStorage.Key, slot?: GameSaveSlotSchema.Type) =>
				requestFx("read", () => readApiFn().readFn(key, slot)),
			writeFx: (key: GameSaveStorage.Key, bytes: Uint8Array, slot?: "current" | "manual") =>
				requestFx("write", () => readApiFn().writeFn(key, bytes, slot)),
			clearFx: (key: GameSaveStorage.Key) =>
				requestFx("clear", () => readApiFn().clearFn(key)),
			listFx: (key: GameSaveStorage.Key) => requestFx("list", () => readApiFn().listFn(key)),
			restoreFx: (key: GameSaveStorage.Key, bytes: Uint8Array) =>
				requestFx("restore", () => readApiFn().restoreFn(key, bytes)),
		} satisfies GameSaveStorage);
	},
);
