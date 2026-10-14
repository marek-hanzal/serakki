import { Effect } from "effect";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameDirectoryStorageError } from "~/game-catalog/error/GameDirectoryStorageError";

/** Adapts the typed preload Promise transport once into an Effect-native GameDirectory capability. */
export const createElectronGameDirectoryStorageFx = Effect.fn(
	"createElectronGameDirectoryStorageFx",
)((readApiFn: () => Window["serakki"]["directory"]) =>
	Effect.succeed({
		listFx: Effect.tryPromise({
			try: () => readApiFn().listFn(),
			catch: (cause) =>
				new GameDirectoryStorageError({
					operation: "list",
					cause,
				}),
		}),
		readFx: Effect.fn("GameDirectoryStorage.readFx")((packageId: string) =>
			Effect.tryPromise({
				try: () => readApiFn().readFn(packageId),
				catch: (cause) =>
					new GameDirectoryStorageError({
						operation: "read",
						cause,
					}),
			}),
		),
		releaseResourcesFx: Effect.fn("GameDirectoryStorage.releaseResourcesFx")((sessionIds) =>
			Effect.tryPromise({
				try: () => readApiFn().releaseResourcesFn(sessionIds),
				catch: (cause) =>
					new GameDirectoryStorageError({
						operation: "release-resources",
						cause,
					}),
			}),
		),
		removeFx: Effect.fn("GameDirectoryStorage.removeFx")((packageId: string) =>
			Effect.tryPromise({
				try: () => readApiFn().removeFn(packageId),
				catch: (cause) =>
					new GameDirectoryStorageError({
						operation: "remove",
						cause,
					}),
			}),
		),
		selectImportFileFx: Effect.tryPromise({
			try: () => readApiFn().selectImportFileFn(),
			catch: (cause) =>
				new GameDirectoryStorageError({
					operation: "select-import-file",
					cause,
				}),
		}),
		importFx: Effect.fn("GameDirectoryStorage.importFx")((sourcePath: string) =>
			Effect.tryPromise({
				try: () => readApiFn().importFn(sourcePath),
				catch: (cause) =>
					new GameDirectoryStorageError({
						operation: "install",
						cause,
					}),
			}),
		),
		installEditorBuildFx: Effect.fn("GameDirectoryStorage.installEditorBuildFx")((record) =>
			Effect.tryPromise({
				try: () => readApiFn().installEditorBuildFn(record),
				catch: (cause) =>
					new GameDirectoryStorageError({
						operation: "install",
						cause,
					}),
			}),
		),
	} satisfies GameDirectoryStorage),
);
