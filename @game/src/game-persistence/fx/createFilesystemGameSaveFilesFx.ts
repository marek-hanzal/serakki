import { Cause, Clock, Data, Effect, FileSystem, Option, Result } from "effect";
import { join } from "node:path";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { cleanupFilesystemPendingFileFx } from "~/filesystem-write/fx/cleanupFilesystemPendingFileFx";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { encodeGameProjectFileStemFn } from "~/game-directory/fn/encodeGameProjectFileStemFn";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { FilesystemGameSaveFiles } from "~/game-persistence/service/FilesystemGameSaveFiles";
const checkpointIntervals = {
	"5-min": 300_000,
	"30-min": 1_800_000,
	"4-hour": 14_400_000,
} as const;

/** Each rolling checkpoint independently initializes or refreshes after its own interval. */
const isGameSaveCheckpointDueFn = ({
	slot,
	savedAt,
	nowMs,
}: {
	readonly slot: GameSaveSlotSchema.Type;
	readonly savedAt: number | null;
	readonly nowMs: number;
}): boolean =>
	slot !== "current" &&
	slot !== "manual" &&
	(savedAt === null || nowMs - savedAt >= checkpointIntervals[slot]);

class GameSaveFilesError extends Data.TaggedError("GameSaveFilesError")<{
	readonly operation: string;
	readonly cause: unknown;
}> {
	override get message(): string {
		return `Game save filesystem operation failed: ${this.operation}`;
	}
}

const failSaveFilesFx = (operation: string, cause: Cause.Cause<unknown>) => {
	const failure = readExactCauseFailureFn(cause);
	if (Option.isSome(failure))
		return Effect.fail(
			failure.value instanceof GameSaveFilesError
				? failure.value
				: new GameSaveFilesError({
						operation,
						cause: failure.value,
					}),
		);
	const error = Cause.findError(cause);
	// Mixed failures bypass typed recovery without discarding their sibling reasons.
	return Result.isFailure(error) ? Effect.failCause(error.failure) : Effect.die(cause);
};

interface Props {
	readonly root: string;
}

/** All slots share one package lock; each timestamp is published atomically with its bytes. */
export const createFilesystemGameSaveFilesFx = Effect.fn("createFilesystemGameSaveFilesFx")(
	function* ({ root }: Props) {
		const fileSystem = yield* FileSystem.FileSystem;
		const filesystemWrite = yield* createFilesystemWriteFx();
		const withKeyLockFx = <A, E>(
			key: GameSaveStorage.Key,
			operationFx: (directory: string) => Effect.Effect<A, E>,
		) =>
			Effect.gen(function* () {
				if (!OpaqueIdSchema.safeParse(key?.packageId).success)
					return yield* Effect.fail(
						new GameSaveFilesError({
							operation: "Invalid Serakki save identity",
							cause: key,
						}),
					);
				const name = encodeGameProjectFileStemFn(key.packageId);
				return yield* filesystemWrite.withLockFx(
					join(root, `.${name}.lock`),
					operationFx(join(root, name)),
				);
			}).pipe(Effect.catchCause((cause) => failSaveFilesFx("access game save", cause)));
		const pathFx = (directory: string, slot: GameSaveSlotSchema.Type) =>
			Effect.gen(function* () {
				const parsed = GameSaveSlotSchema.safeParse(slot);
				if (!parsed.success)
					return yield* Effect.fail(
						new GameSaveFilesError({
							operation: "invalid save slot",
							cause: slot,
						}),
					);
				return join(directory, `${parsed.data}.serasave`);
			});
		const readSlotFx = (directory: string, slot: GameSaveSlotSchema.Type) =>
			Effect.gen(function* () {
				const path = yield* pathFx(directory, slot);
				return (yield* fileSystem.exists(path))
					? Uint8Array.from(yield* fileSystem.readFile(path))
					: null;
			});
		const timestampFx = (directory: string, slot: GameSaveSlotSchema.Type) =>
			Effect.gen(function* () {
				const path = yield* pathFx(directory, slot);
				if (!(yield* fileSystem.exists(path))) return null;
				return Option.match((yield* fileSystem.stat(path)).mtime, {
					onNone: () => null,
					onSome: (date) => date.getTime(),
				});
			});
		const replaceFx = (
			directory: string,
			slot: GameSaveSlotSchema.Type,
			bytes: Uint8Array,
			now: number,
		) =>
			Effect.gen(function* () {
				if (!(bytes instanceof Uint8Array))
					return yield* Effect.fail(
						new GameSaveFilesError({
							operation: "invalid save bytes",
							cause: bytes,
						}),
					);
				const target = yield* pathFx(directory, slot);
				const pending = `${target}.pending`;
				yield* fileSystem.makeDirectory(directory, {
					recursive: true,
				});
				// The package lock owns this fixed temporary path. Failed writes never truncate a live slot.
				yield* Effect.gen(function* () {
					yield* fileSystem.writeFile(pending, bytes);
					yield* fileSystem.utimes(pending, new Date(now), new Date(now));
					yield* fileSystem.rename(pending, target);
				}).pipe(
					Effect.catchCause((cause) => failSaveFilesFx(`replace ${slot} save`, cause)),
					Effect.ensuring(
						cleanupFilesystemPendingFileFx({
							fileSystem,
							pending,
						}),
					),
				);
			});
		const readFx = (key: GameSaveStorage.Key, slot: GameSaveSlotSchema.Type = "current") =>
			withKeyLockFx(key, (directory) => readSlotFx(directory, slot));
		const writeFx = (
			key: GameSaveStorage.Key,
			bytes: Uint8Array,
			slot: "current" | "manual" = "current",
		) =>
			withKeyLockFx(key, (directory) =>
				Effect.gen(function* () {
					if (slot !== "current" && slot !== "manual")
						return yield* Effect.fail(
							new GameSaveFilesError({
								operation: "invalid writable save slot",
								cause: slot,
							}),
						);
					const now = yield* Clock.currentTimeMillis;
					yield* replaceFx(directory, slot, bytes, now);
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
								nowMs: now,
							})
						)
							yield* replaceFx(directory, checkpoint, bytes, now);
					}
				}),
			);
		const listFx = (key: GameSaveStorage.Key) =>
			withKeyLockFx(key, (directory) =>
				Effect.forEach(GameSaveSlotSchema.options, (slot) =>
					timestampFx(directory, slot).pipe(
						Effect.map((savedAt) => ({
							slot,
							savedAt,
						})),
					),
				),
			);
		const snapshotFx = (key: GameSaveStorage.Key) =>
			withKeyLockFx(key, (directory) =>
				Effect.gen(function* () {
					const snapshot: FilesystemGameSaveFiles.Snapshot[] = [];
					for (const slot of GameSaveSlotSchema.options) {
						const bytes = yield* readSlotFx(directory, slot);
						if (bytes === null) continue;
						snapshot.push({
							slot,
							savedAt: (yield* timestampFx(directory, slot)) ?? 0,
							bytes,
						});
					}
					return snapshot;
				}),
			);
		const restoreFx = (key: GameSaveStorage.Key, bytes: Uint8Array) =>
			withKeyLockFx(key, (directory) =>
				Effect.gen(function* () {
					yield* replaceFx(directory, "current", bytes, yield* Clock.currentTimeMillis);
				}),
			);
		const clearFx = (key: GameSaveStorage.Key) =>
			withKeyLockFx(key, (directory) =>
				fileSystem.remove(directory, {
					recursive: true,
					force: true,
				}),
			);
		return {
			readFx,
			writeFx,
			listFx,
			snapshotFx,
			restoreFx,
			clearFx,
		} satisfies FilesystemGameSaveFiles;
	},
);
