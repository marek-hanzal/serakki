import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { Preferences } from "~/settings/service/Preferences";
import { CursorSizeAtom } from "~/settings/atom/CursorSizeAtom";
import { GraphicsSettingsAtom } from "~/settings/atom/GraphicsSettingsAtom";

/**
 * Restores the accepted cursor and rendering choices before Settings or a Board mounts. Sound
 * publishes through the launcher startup.
 */
export const bootstrapPreferencesFx = Effect.fn("bootstrapPreferencesFx")(function* () {
	const preferences = yield* (yield* Preferences).readFx;
	yield* Atom.set(CursorSizeAtom, preferences.cursorSize);
	yield* Atom.set(GraphicsSettingsAtom, preferences.graphics);
});
