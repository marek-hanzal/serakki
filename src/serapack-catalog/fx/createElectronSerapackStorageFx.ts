import { Effect } from "effect";
import type { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { SerapackStorageError } from "~/serapack-catalog/error/SerapackStorageError";

/** Adapts the typed preload Promise transport once into an Effect-native Serapack capability. */
export const createElectronSerapackStorageFx = Effect.fn("createElectronSerapackStorageFx")(
	(readApiFn: () => Window["serakki"]["serapack"]) =>
		Effect.succeed({
			listFx: Effect.tryPromise({
				try: () => readApiFn().listFn(),
				catch: (cause) =>
					new SerapackStorageError({
						operation: "list",
						cause,
					}),
			}),
			readFx: Effect.fn("SerapackStorage.readFx")((packageId: string) =>
				Effect.tryPromise({
					try: () => readApiFn().readFn(packageId),
					catch: (cause) =>
						new SerapackStorageError({
							operation: "read",
							cause,
						}),
				}),
			),
			releaseInstallationsFx: Effect.fn("SerapackStorage.releaseInstallationsFx")(
				(leaseIds) =>
					Effect.tryPromise({
						try: () => readApiFn().releaseInstallationFn(leaseIds),
						catch: (cause) =>
							new SerapackStorageError({
								operation: "release-installations",
								cause,
							}),
					}),
			),
			removeFx: Effect.fn("SerapackStorage.removeFx")((packageId: string) =>
				Effect.tryPromise({
					try: () => readApiFn().removeFn(packageId),
					catch: (cause) =>
						new SerapackStorageError({
							operation: "remove",
							cause,
						}),
				}),
			),
			selectImportFileFx: Effect.tryPromise({
				try: () => readApiFn().selectImportFileFn(),
				catch: (cause) =>
					new SerapackStorageError({
						operation: "select-import-file",
						cause,
					}),
			}),
			importFx: Effect.fn("SerapackStorage.importFx")((sourcePath: string) =>
				Effect.tryPromise({
					try: () => readApiFn().importFn(sourcePath),
					catch: (cause) =>
						new SerapackStorageError({
							operation: "install",
							cause,
						}),
				}),
			),
			installEditorBuildFx: Effect.fn("SerapackStorage.installEditorBuildFx")((record) =>
				Effect.tryPromise({
					try: () => readApiFn().installEditorBuildFn(record),
					catch: (cause) =>
						new SerapackStorageError({
							operation: "install",
							cause,
						}),
				}),
			),
			openUserDirectoryFx: Effect.tryPromise({
				try: () => readApiFn().openUserDirectoryFn(),
				catch: (cause) =>
					new SerapackStorageError({
						operation: "open-user-directory",
						cause,
					}),
			}),
		} satisfies SerapackStorage),
);
