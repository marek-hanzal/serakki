import { Effect } from "effect";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";

/** Reads the host preference that exposes save-scoped cheat tooling. */
export const readCheatAvailabilityFx = Effect.fn("readCheatAvailabilityFx")(() =>
	CheatAvailabilityPreferences.pipe(Effect.flatMap((preferences) => preferences.readFx)),
);
