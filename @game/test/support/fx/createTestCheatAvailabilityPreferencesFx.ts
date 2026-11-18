import { Effect, Semaphore } from "effect";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";

/** Provides one serialized callback preference host across mounted test callers. */
export const createTestCheatAvailabilityPreferencesFx = Effect.fn(
	"createTestCheatAvailabilityPreferencesFx",
)(
	(
		getApiFn: () => {
			readAvailableFn: () => Promise<boolean>;
			writeAvailableFn: (available: boolean) => Promise<void>;
		},
	) =>
		Effect.gen(function* () {
			const writes = yield* Semaphore.make(1);
			return {
				readFx: Effect.tryPromise({
					try: async () =>
						CheatAvailabilitySchema.parse(await getApiFn().readAvailableFn()),
					catch: (cause) => cause,
				}),
				// Keep an admitted native write alive before allowing the next preference through.
				writeFx: (available) =>
					writes.withPermits(1)(
						Effect.uninterruptible(
							Effect.tryPromise({
								try: async () =>
									getApiFn().writeAvailableFn(
										CheatAvailabilitySchema.parse(available),
									),
								catch: (cause) => cause,
							}),
						),
					),
			} satisfies CheatAvailabilityPreferences;
		}),
);
