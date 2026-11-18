import { Effect } from "effect";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";

/** Reads the host preference that enables cheat tooling and engine commands. */
export const readCheatAvailabilityFx = Effect.fn("readCheatAvailabilityFx")(() =>
	CheatAvailabilityPreferences.pipe(Effect.flatMap((preferences) => preferences.readFx)),
);
