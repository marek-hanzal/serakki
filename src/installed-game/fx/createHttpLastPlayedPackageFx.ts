import { preferencesLastPlayedWriteFn } from "~/application-backend/serverfn/preferencesLastPlayedWriteFn";
import { preferencesLastPlayedReadFn } from "~/application-backend/serverfn/preferencesLastPlayedReadFn";
import { Effect, Semaphore } from "effect";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { type LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";
/** Issued selection writes settle in client order even when the departing Game is interrupted. */
export const createHttpLastPlayedPackageFx = Effect.fn("createHttpLastPlayedPackageFx")(function* (
	connection: BackendConnection,
) {
	const writes = yield* Semaphore.make(1);
	return {
		readFx: connection.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise({
					try: (signal) =>
						preferencesLastPlayedReadFn({
							fetch: connection.fetchFn,
							signal,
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
				Effect.mapError(
					(cause) =>
						new LastPackageIdError({
							operation: "write",
							cause,
						}),
				),
				Effect.andThen(
					writes.withPermits(1)(
						Effect.uninterruptible(
							Effect.tryPromise({
								try: async () => {
									await preferencesLastPlayedWriteFn({
										fetch: connection.fetchFn,
										data: {
											packageId,
										},
									});
								},
								catch: (cause) =>
									new LastPackageIdError({
										operation: "write",
										cause,
									}),
							}),
						),
					),
				),
			),
	} satisfies LastPlayedPackage;
});
