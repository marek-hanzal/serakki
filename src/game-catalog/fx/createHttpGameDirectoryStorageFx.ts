import { gamesInstallBuildFn } from "~/game-catalog/serverfn/GameServerFns";
import { gamesRegisterFn } from "~/game-catalog/serverfn/GameServerFns";
import { gamesReleaseFn } from "~/game-catalog/serverfn/GameServerFns";
import { gamesRemoveFn } from "~/game-catalog/serverfn/GameServerFns";
import { gamesReadFn } from "~/game-catalog/serverfn/GameServerFns";
import { gamesListFn } from "~/game-catalog/serverfn/GameServerFns";
import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameDirectoryStorageError } from "~/game-catalog/error/GameDirectoryStorageError";
/** One typed HTTP catalog transport; native directory selection remains an optional host capability. */
export const createHttpGameDirectoryStorageFx = Effect.fn("createHttpGameDirectoryStorageFx")(
	(connection: BackendConnection, readFetchFn: typeof fetch = connection.fetchFn) => {
		const requestFx = <A>(
			operation: GameDirectoryStorageError["operation"],
			requestFn: (signal: AbortSignal) => Promise<A>,
		) =>
			connection.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise({
						try: requestFn,
						catch: (cause) =>
							new GameDirectoryStorageError({
								operation,
								cause,
							}),
					}),
				),
			);
		return Effect.succeed({
			listFx: requestFx(
				"list",
				async (signal) =>
					await gamesListFn({
						fetch: readFetchFn,
						signal,
					}),
			),
			readFx: (packageId) =>
				requestFx(
					"read",
					async (signal) =>
						await gamesReadFn({
							fetch: readFetchFn,
							signal,
							data: {
								packageId,
							},
						}),
				),
			removeFx: (packageId) =>
				requestFx("remove", async () => {
					await gamesRemoveFn({
						fetch: connection.fetchFn,
						data: {
							packageId,
						},
					});
				}),
			releaseResourcesFx: (sessionIds) =>
				requestFx("release-resources", async () => {
					await gamesReleaseFn({
						fetch: connection.fetchFn,
						data: {
							sessionIds: Array.from(sessionIds),
						},
					});
				}),
			importFx: (root) =>
				requestFx(
					"install",
					async () =>
						await gamesRegisterFn({
							fetch: connection.fetchFn,
							data: {
								root,
							},
						}),
				),
			installEditorBuildFx: (record) =>
				requestFx(
					"install",
					async () =>
						await gamesInstallBuildFn({
							fetch: connection.fetchFn,
							data: record,
						}),
				),
		} satisfies GameDirectoryStorage);
	},
);
