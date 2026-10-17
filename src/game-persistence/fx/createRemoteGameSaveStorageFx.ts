import { Clock, Effect, Semaphore } from "effect";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { GameSaveStorageError } from "~/game-persistence/error/GameSaveStorageError";
import { isGameSaveCheckpointDueFn } from "~/game-persistence/fn/isGameSaveCheckpointDueFn";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";

const maxSaveBytes = 32 * 1_024 * 1_024;

/** Uses the desktop save tree; the local gate settles an admitted save before clear or restore. */
export const createRemoteGameSaveStorageFx = Effect.fn("createRemoteGameSaveStorageFx")(function* ({
	fileSystem,
}: createRemoteGameSaveStorageFx.Props) {
	const gate = yield* Semaphore.make(1);
	const withKeyFx = <A>(
		operation: string,
		key: GameSaveStorage.Key,
		operationFx: (directory: string) => Effect.Effect<A, unknown>,
	) =>
		gate
			.withPermits(1)(
				Effect.gen(function* () {
					const packageId = yield* Effect.try(() => IdSchema.parse(key?.packageId));
					return yield* operationFx(
						`game/saves/${encodeGameProjectFileStemFn(packageId)}/`,
					);
				}),
			)
			.pipe(
				Effect.mapError(
					(cause) =>
						new GameSaveStorageError({
							operation,
							cause,
						}),
				),
			);
	const pathFx = (directory: string, slot: GameSaveSlotSchema.Type) =>
		Effect.try(() => `${directory}${GameSaveSlotSchema.parse(slot)}.serasave`);
	const timestampFx = (directory: string, slot: GameSaveSlotSchema.Type) =>
		Effect.gen(function* () {
			const path = yield* pathFx(directory, slot);
			const stat = yield* fileSystem.statFx(path);
			return stat?.modifiedAtMs ?? null;
		});
	const replaceFx = (directory: string, slot: GameSaveSlotSchema.Type, bytes: Uint8Array) =>
		Effect.gen(function* () {
			const path = yield* pathFx(directory, slot);
			if (!(bytes instanceof Uint8Array) || bytes.byteLength > maxSaveBytes)
				return yield* Effect.fail(
					new Error("Save content exceeds its byte limit or is not opaque bytes."),
				);
			yield* fileSystem.writeFx(path, bytes, "application/octet-stream");
		});
	return {
		readFx: (key, slot = "current") =>
			withKeyFx("read", key, (directory) =>
				Effect.gen(function* () {
					const path = yield* pathFx(directory, slot);
					const bytes = yield* fileSystem.readFx(path);
					if (bytes !== null && bytes.byteLength > maxSaveBytes)
						return yield* Effect.fail(new Error("Stored save exceeds its byte limit."));
					return bytes;
				}),
			),
		writeFx: (key, bytes, slot = "current") =>
			withKeyFx("write", key, (directory) =>
				Effect.gen(function* () {
					if (slot !== "current" && slot !== "manual")
						return yield* Effect.fail(
							new Error("Only current and manual save slots accept writes."),
						);
					const nowMs = yield* Clock.currentTimeMillis;
					yield* replaceFx(directory, slot, bytes);
					if (slot === "manual") return;
					for (const checkpoint of [
						"5-min",
						"30-min",
						"4-hour",
					] as const) {
						const savedAt = yield* timestampFx(directory, checkpoint);
						if (
							isGameSaveCheckpointDueFn({
								slot: checkpoint,
								savedAt,
								nowMs,
							})
						)
							yield* replaceFx(directory, checkpoint, bytes);
					}
				}),
			),
		restoreFx: (key, bytes) =>
			withKeyFx("restore", key, (directory) => replaceFx(directory, "current", bytes)),
		listFx: (key) =>
			withKeyFx("list", key, (directory) =>
				fileSystem.listFx(directory).pipe(
					Effect.map((files) =>
						GameSaveSlotSchema.options.map((slot) => ({
							slot,
							savedAt:
								files.find((file) => file.path === `${directory}${slot}.serasave`)
									?.modifiedAtMs ?? null,
						})),
					),
				),
			),
		clearFx: (key) =>
			withKeyFx("clear", key, (directory) =>
				Effect.forEach(GameSaveSlotSchema.options, (slot) =>
					pathFx(directory, slot).pipe(
						Effect.flatMap((path) => fileSystem.removeFx(path)),
					),
				).pipe(Effect.asVoid),
			),
	} satisfies GameSaveStorage;
});

export namespace createRemoteGameSaveStorageFx {
	export interface Props {
		readonly fileSystem: RemoteFileSystem;
	}
}
