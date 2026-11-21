import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { Preferences } from "~/application-settings/service/Preferences";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { CursorSizeAtom } from "~/application-settings/atom/CursorSizeAtom";
import { GraphicsSettingsAtom } from "~/application-settings/atom/GraphicsSettingsAtom";
import { SimpleModePreferenceAtom } from "~/application-settings/atom/SimpleModePreferenceAtom";

/**
 * Restores the accepted player choices before Game presentation, Settings or an installed Game
 * mounts. Sound, cheat permission and the last package publish through the launcher startup.
 */
export const bootstrapPreferencesFx = Effect.fn("bootstrapPreferencesFx")(function* () {
	const preferences = yield* (yield* Preferences).readFx;
	yield* Atom.set(GameLanguageAtom, preferences.language);
	yield* Atom.set(CursorSizeAtom, preferences.cursorSize);
	yield* Atom.set(GraphicsSettingsAtom, preferences.graphics);
	yield* Atom.set(SimpleModePreferenceAtom, preferences.simpleMode);
});
