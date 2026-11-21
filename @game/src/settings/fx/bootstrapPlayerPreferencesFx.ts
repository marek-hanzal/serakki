import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { SimpleModePreferenceAtom } from "~/settings/atom/SimpleModePreferenceAtom";
import { bootstrapPreferencesFx } from "~/settings/fx/bootstrapPreferencesFx";

/**
 * Restores the accepted presentation and player choices before Game presentation, Settings or an
 * installed Game mounts. Sound, cheat permission and the last package publish through the launcher
 * startup.
 */
export const bootstrapPlayerPreferencesFx = Effect.fn("bootstrapPlayerPreferencesFx")(function* () {
	yield* bootstrapPreferencesFx();
	const preferences = yield* (yield* PlayerPreferences).readFx;
	yield* Atom.set(GameLanguageAtom, preferences.language);
	yield* Atom.set(SimpleModePreferenceAtom, preferences.simpleMode);
});
