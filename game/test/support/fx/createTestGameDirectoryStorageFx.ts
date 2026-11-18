import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { Effect } from "effect";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameDirectoryStorageError } from "~/game-catalog/error/GameDirectoryStorageError";

/** Provides callback catalog operations to higher-level tests without an HTTP host. */
export const createTestGameDirectoryStorageFx = Effect.fn("createTestGameDirectoryStorageFx")(
	(readApiFn: () => TestRendererApi.Api["directory"]) =>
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
					try: async () =>
						(await readApiFn().readFn(packageId)).map((file) => ({
							...file,
							resourceSessionId: file.resourceSessionId ?? "test-resource-session",
						})),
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
			installStudioBuildFx: Effect.fn("GameDirectoryStorage.installStudioBuildFx")((record) =>
				Effect.tryPromise({
					try: () => readApiFn().installStudioBuildFn(record),
					catch: (cause) =>
						new GameDirectoryStorageError({
							operation: "install",
							cause,
						}),
				}),
			),
		} satisfies GameDirectoryStorage),
);
