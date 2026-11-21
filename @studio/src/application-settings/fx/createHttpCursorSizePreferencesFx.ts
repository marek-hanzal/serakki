import { Effect, Semaphore } from "effect";
import type { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import type { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";
import { preferencesCursorSizeReadFn } from "~studio/application-backend/serverfn/preferencesCursorSizeReadFn";
import { preferencesCursorSizeWriteFn } from "~studio/application-backend/serverfn/preferencesCursorSizeWriteFn";

/** Native slider writes keep admission order instead of racing later values with older responses. */
export const createHttpCursorSizePreferencesFx = Effect.fn("createHttpCursorSizePreferencesFx")(
	(connection: BackendConnection) =>
		Effect.gen(function* () {
			const writes = yield* Semaphore.make(1);
			return {
				readFx: connection.readyFx.pipe(
					Effect.andThen(
						Effect.tryPromise({
							try: (signal) =>
								preferencesCursorSizeReadFn({
									fetch: connection.fetchFn,
									signal,
								}),
							catch: (cause) => cause,
						}),
					),
				),
				writeFx: (size) =>
					connection.readyFx.pipe(
						Effect.andThen(
							writes.withPermits(1)(
								Effect.uninterruptible(
									Effect.tryPromise({
										try: async () => {
											await preferencesCursorSizeWriteFn({
												fetch: connection.fetchFn,
												data: size,
											});
										},
										catch: (cause) => cause,
									}),
								),
							),
						),
					),
			} satisfies CursorSizePreferences;
		}),
);
