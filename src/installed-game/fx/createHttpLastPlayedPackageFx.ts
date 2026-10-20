import { preferencesLastPlayedWriteFn } from "~/application-backend/serverfn/preferencesLastPlayedWriteFn";
import { preferencesLastPlayedReadFn } from "~/application-backend/serverfn/preferencesLastPlayedReadFn";
import { Effect } from "effect";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { type LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";
export const createHttpLastPlayedPackageFx = Effect.fn("createHttpLastPlayedPackageFx")(
	(connection: BackendConnection) => {
		return Effect.succeed({
			readFx: connection.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise({
						try: () =>
							preferencesLastPlayedReadFn({
								fetch: connection.fetchFn,
							}),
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
								await preferencesLastPlayedWriteFn({
									fetch: connection.fetchFn,
									data: {
										packageId,
									},
								});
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
