import { Effect } from "effect";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";

/** Reads the validated accent preference from the selected renderer host. */
export const readAppearanceAccentFx = Effect.fn("readAppearanceAccentFx")(() =>
	AppearanceAccentPreferences.pipe(Effect.flatMap((preferences) => preferences.readFx)),
);
