import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { Data, Effect } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { SaveApi } from "~/game-persistence/http/SaveApi";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";

class HttpGameSaveStorageError extends Data.TaggedError("HttpGameSaveStorageError")<{
	readonly operation: "read" | "write" | "clear" | "list" | "restore";
	readonly cause: unknown;
}> {}

/** HTTP carries the same opaque save bytes as local filesystem persistence. */
export const createHttpGameSaveStorageFx = Effect.fn("createHttpGameSaveStorageFx")(
	(connection: BackendConnection) => {
		const client = hc<typeof SaveApi>(connection.baseUrl, {
			fetch: connection.fetchFn,
		});
		const requestFx = <A>(
			operation: HttpGameSaveStorageError["operation"],
			requestFn: () => Promise<A>,
		) =>
			connection.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise({
						try: requestFn,
						catch: (cause) =>
							new HttpGameSaveStorageError({
								operation,
								cause,
							}),
					}),
				),
			);
		const assertResponseFn = async (response: Response) => {
			if (!response.ok) throw await response.json();
		};
		return Effect.succeed({
			readFx: (key: GameSaveStorage.Key, slot?: GameSaveSlotSchema.Type) =>
				requestFx("read", async () => {
					const response = await client.saves.read.$get({
						query: {
							packageId: JSON.stringify(key.packageId),
							...(slot === undefined
								? {}
								: {
										slot,
									}),
						},
					});
					await assertResponseFn(response);
					return response.status === 204
						? null
						: new Uint8Array(await response.arrayBuffer());
				}),
			writeFx: (key: GameSaveStorage.Key, bytes: Uint8Array, slot?: "current" | "manual") =>
				requestFx("write", async () => {
					await assertResponseFn(
						await client.saves.write.$post(
							{
								query: {
									packageId: JSON.stringify(key.packageId),
									...(slot === undefined
										? {}
										: {
												slot,
											}),
								},
							},
							{
								init: {
									body: Uint8Array.from(bytes),
									headers: {
										"Content-Type": "application/octet-stream",
									},
								},
							},
						),
					);
				}),
			clearFx: (key) =>
				requestFx("clear", async () => {
					await assertResponseFn(
						await client.saves.clear.$post({
							json: key,
						}),
					);
				}),
			listFx: (key) =>
				requestFx("list", async () => {
					const response = await client.saves.list.$post({
						json: key,
					});
					await assertResponseFn(response);
					return parseResponse(response);
				}),
			restoreFx: (key, bytes) =>
				requestFx("restore", async () => {
					await assertResponseFn(
						await client.saves.restore.$post(
							{
								query: {
									packageId: JSON.stringify(key.packageId),
								},
							},
							{
								init: {
									body: Uint8Array.from(bytes),
									headers: {
										"Content-Type": "application/octet-stream",
									},
								},
							},
						),
					);
				}),
		} satisfies GameSaveStorage);
	},
);
