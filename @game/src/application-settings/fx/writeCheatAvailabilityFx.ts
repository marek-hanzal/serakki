import { Effect } from "effect";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";

/** Persists one application-wide cheat-tool availability value through the host. */
export const writeCheatAvailabilityFx = Effect.fn("writeCheatAvailabilityFx")(
	(available: CheatAvailabilitySchema.Type) =>
		CheatAvailabilityPreferences.pipe(
			Effect.flatMap((preferences) => preferences.writeFx(available)),
		),
);
