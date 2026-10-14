import { Effect } from "effect";
import { hc, parseResponse } from "hono/client";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { PreferenceApi } from "~/application-backend/http/PreferenceApi";
import type { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";

export const createHttpLastPlayedPackageFx = Effect.fn("createHttpLastPlayedPackageFx")(
	(connection: BackendConnection) => {
		const client = hc<typeof PreferenceApi>(connection.baseUrl, {
			fetch: connection.fetchFn,
		});
		return Effect.succeed({
			readFx: connection.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise({
						try: () => parseResponse(client.preferences["last-played"].read.$post()),
						catch: (cause) => cause,
					}),
				),
				Effect.mapError(
					(cause) =>
						new LastPackageIdError({
							operation: "read",
							cause,
						}),
				),
			),
			writeFx: (packageId) =>
				connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: async () => {
								await parseResponse(
									client.preferences["last-played"].write.$post({
										json: {
											packageId,
										},
									}),
								);
							},
							catch: (cause) => cause,
						}),
					),
					Effect.mapError(
						(cause) =>
							new LastPackageIdError({
								operation: "write",
								cause,
							}),
					),
				),
		} satisfies LastPlayedPackage);
	},
);
