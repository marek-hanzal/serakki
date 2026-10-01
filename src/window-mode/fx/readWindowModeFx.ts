import { Effect } from "effect";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";

/** Reads the validated persisted mode from the native window host. */
export const readWindowModeFx = Effect.fn("readWindowModeFx")(() =>
	WindowModePreferences.pipe(Effect.flatMap((preferences) => preferences.readFx)),
);
