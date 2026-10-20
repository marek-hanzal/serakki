import { createGameMediaAccessFx } from "~/game-catalog/fx/createGameMediaAccessFx";
import { gamesRenewResourcesFn } from "~/game-catalog/serverfn/gamesRenewResourcesFn";
import { gamesInstallBuildFn } from "~/game-catalog/serverfn/gamesInstallBuildFn";
import { gamesRegisterFn } from "~/game-catalog/serverfn/gamesRegisterFn";
import { gamesReleaseFn } from "~/game-catalog/serverfn/gamesReleaseFn";
import { gamesRemoveFn } from "~/game-catalog/serverfn/gamesRemoveFn";
import { gamesReadFn } from "~/game-catalog/serverfn/gamesReadFn";
import { gamesListFn } from "~/game-catalog/serverfn/gamesListFn";
import { Effect } from "effect";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { type GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameDirectoryStorageError } from "~/game-catalog/error/GameDirectoryStorageError";
/** One typed HTTP catalog transport; native directory selection remains an optional host capability. */
export const createHttpGameDirectoryStorageFx = Effect.fn("createHttpGameDirectoryStorageFx")(
	function* (connection: BackendConnection, readFetchFn: typeof fetch = connection.fetchFn) {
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
		const renewResourceAccessFx = (filename: string) =>
			requestFx("read", (signal) =>
				gamesRenewResourcesFn({
					fetch: readFetchFn,
					signal,
					data: {
						filename,
					},
				}),
			);
		const createMediaUrlFx = yield* createGameMediaAccessFx(
			renewResourceAccessFx,
			connection.readyFx,
		);
		return {
			createMediaUrlFx,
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
		} satisfies GameDirectoryStorage;
	},
);
