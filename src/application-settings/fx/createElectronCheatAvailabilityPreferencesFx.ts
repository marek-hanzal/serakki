import { Effect, Semaphore } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { CheatAvailabilitySchema } from "~electron/contract/cheat/CheatAvailabilitySchema";

/** One host owns cheat-preference write ordering across mounted callers. */
export const createElectronCheatAvailabilityPreferencesFx = Effect.fn(
	"createElectronCheatAvailabilityPreferencesFx",
)((getApiFn: () => SerakkiElectronApi.Api["cheats"]) =>
	Effect.gen(function* () {
		const writes = yield* Semaphore.make(1);
		return {
			readFx: Effect.tryPromise({
				try: async () => CheatAvailabilitySchema.parse(await getApiFn().readAvailableFn()),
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
