import { preferencesCheatsWriteFn } from "~/application-backend/serverfn/preferencesCheatsWriteFn";
import { preferencesCheatsReadFn } from "~/application-backend/serverfn/preferencesCheatsReadFn";
import { Effect, Semaphore } from "effect";
import { type BackendConnection } from "~/backend-connection/service/BackendConnection";
import { type CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
/** Preference ordering belongs to this client rather than mounted settings controls. */
export const createHttpCheatAvailabilityPreferencesFx = Effect.fn(
	"createHttpCheatAvailabilityPreferencesFx",
)((connection: BackendConnection) => {
	return Semaphore.make(1).pipe(
		Effect.map(
			(writes) =>
				({
					readFx: connection.readyFx.pipe(
						Effect.andThen(
							Effect.tryPromise({
								try: (signal) =>
									preferencesCheatsReadFn({
										fetch: connection.fetchFn,
										signal,
									}),
								catch: (cause) => cause,
							}),
						),
					),
					writeFx: (available) =>
						connection.readyFx.pipe(
							Effect.andThen(
								writes.withPermits(1)(
									Effect.uninterruptible(
										Effect.tryPromise({
											try: async () => {
												await preferencesCheatsWriteFn({
													fetch: connection.fetchFn,
													data: {
														available,
													},
												});
											},
											catch: (cause) => cause,
										}),
									),
								),
							),
						),
				}) satisfies CheatAvailabilityPreferences,
		),
	);
});
