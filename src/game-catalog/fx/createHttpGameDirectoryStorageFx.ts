import { Effect } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { GameApi } from "~/game-catalog/http/GameApi";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameDirectoryStorageError } from "~/game-catalog/error/GameDirectoryStorageError";

/** One typed HTTP catalog transport; native directory selection remains an optional host capability. */
export const createHttpGameDirectoryStorageFx = Effect.fn("createHttpGameDirectoryStorageFx")(
	(connection: BackendConnection) => {
		const client = hc<typeof GameApi>(connection.baseUrl, {
			fetch: connection.fetchFn,
		});
		const requestFx = <A>(
			operation: GameDirectoryStorageError["operation"],
			requestFn: () => Promise<A>,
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
			listFx: requestFx("list", async () => parseResponse(await client.games.list.$post())),
			readFx: (packageId) =>
				requestFx("read", async () =>
					parseResponse(
						await client.games.read.$post({
							json: {
								packageId,
							},
						}),
					),
				),
			removeFx: (packageId) =>
				requestFx("remove", async () => {
					await parseResponse(
						await client.games.remove.$post({
							json: {
								packageId,
							},
						}),
					);
				}),
			releaseResourcesFx: (sessionIds) =>
				requestFx("release-resources", async () => {
					await parseResponse(
						await client.games.release.$post({
							json: {
								sessionIds: Array.from(sessionIds),
							},
						}),
					);
				}),
			importFx: (root) =>
				requestFx("install", async () =>
					parseResponse(
						await client.games.register.$post({
							json: {
								root,
							},
						}),
					),
				),
			installEditorBuildFx: (record) =>
				requestFx("install", async () =>
					parseResponse(
						await client.games["install-build"].$post({
							json: record,
						}),
					),
				),
		} satisfies GameDirectoryStorage);
	},
);
