import { Cause, Clock, Data, Effect, FileSystem, Option } from "effect";
import { join } from "node:path";
import { recoverExactCauseFailureFx } from "~/effect-cause/fx/recoverExactCauseFailureFx";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { encodeGameProjectFileStemFn } from "~/game-directory/fn/encodeGameProjectFileStemFn";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { FilesystemGameSaveFiles } from "~/game-persistence/service/FilesystemGameSaveFiles";
/** Each rolling checkpoint independently initializes or refreshes after its own interval. */
const checkpointIntervals = {
	"5-min": 300_000,
	"30-min": 1_800_000,
	"4-hour": 14_400_000,
} as const;

class GameSaveFilesError extends Data.TaggedError("GameSaveFilesError")<{
	readonly operation: string;
	readonly cause: unknown;
}> {
	override get message(): string {
		return `Game save filesystem operation failed: ${this.operation}`;
	}
}

const failSaveFilesFx = (operation: string, cause: Cause.Cause<unknown>) => {
	return recoverExactCauseFailureFx(cause, (failure) =>
		Effect.fail(
			failure instanceof GameSaveFilesError
				? failure
				: new GameSaveFilesError({
						operation,
						cause: failure,
					}),
		),
	);
};

interface Props {
	readonly root: string;
}

interface SaveDirectory {
	readonly lock: string;
	readonly directory: string;
}

/**
 * All slots share one package lock: each slot's bytes replace it atomically and its timestamp is set
 * before the lock is released, so locked readers never see one without the other.
 */
export const createFilesystemGameSaveFilesFx = Effect.fn("createFilesystemGameSaveFilesFx")(
	function* ({ root }: Props) {
		const fileSystem = yield* FileSystem.FileSystem;
		const filesystemWrite = yield* createFilesystemWriteFx();
		const withKeyLockFx = <A, E>(
			key: GameSaveStorage.Key,
			operationFx: (save: SaveDirectory) => Effect.Effect<A, E>,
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
				const lock = join(root, `.${name}.lock`);
				return yield* filesystemWrite.withLockFx(
					lock,
					operationFx({
						lock,
						directory: join(root, name),
					}),
				);
			}).pipe(Effect.catchCause((cause) => failSaveFilesFx("access game save", cause)));
		const pathFn = (directory: string, slot: GameSaveSlotSchema.Type) =>
			join(directory, `${slot}.serasave`);
		const readSlotFx = (directory: string, slot: GameSaveSlotSchema.Type) =>
			Effect.gen(function* () {
				const path = pathFn(directory, slot);
				return (yield* fileSystem.exists(path))
					? Uint8Array.from(yield* fileSystem.readFile(path))
					: null;
			});
		const timestampFx = (directory: string, slot: GameSaveSlotSchema.Type) =>
			Effect.gen(function* () {
				const path = pathFn(directory, slot);
				if (!(yield* fileSystem.exists(path))) return null;
				return Option.match((yield* fileSystem.stat(path)).mtime, {
					onNone: () => null,
					onSome: (date) => date.getTime(),
				});
			});
		const replaceFx = (
			{ lock, directory }: SaveDirectory,
			slot: GameSaveSlotSchema.Type,
			bytes: Uint8Array,
			now: number,
		) =>
			Effect.gen(function* () {
				const target = pathFn(directory, slot);
				// Failed writes never truncate a live slot.
				yield* filesystemWrite.replaceFileFx({
					lock,
					target,
					bytes,
					atomic: true,
				});
				yield* fileSystem.utimes(target, new Date(now), new Date(now));
			}).pipe(Effect.catchCause((cause) => failSaveFilesFx(`replace ${slot} save`, cause)));
		const readFx = (key: GameSaveStorage.Key, slot: GameSaveSlotSchema.Type = "current") =>
			withKeyLockFx(key, ({ directory }) => readSlotFx(directory, slot));
		const writeFx = (
			key: GameSaveStorage.Key,
			bytes: Uint8Array,
			slot: "current" | "manual" = "current",
		) =>
			withKeyLockFx(key, (save) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					yield* replaceFx(save, slot, bytes, now);
					if (slot === "manual") return;
					for (const checkpoint of [
						"5-min",
						"30-min",
						"4-hour",
					] as const) {
						const savedAt = yield* timestampFx(save.directory, checkpoint);
						if (savedAt === null || now - savedAt >= checkpointIntervals[checkpoint])
							yield* replaceFx(save, checkpoint, bytes, now);
					}
				}),
			);
		const listFx = (key: GameSaveStorage.Key) =>
			withKeyLockFx(key, ({ directory }) =>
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
			withKeyLockFx(key, ({ directory }) =>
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
			withKeyLockFx(key, (save) =>
				Effect.gen(function* () {
					yield* replaceFx(save, "current", bytes, yield* Clock.currentTimeMillis);
				}),
			);
		const clearFx = (key: GameSaveStorage.Key) =>
			withKeyLockFx(key, ({ directory }) =>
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
