import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";

/** Restores the player's explicit choice before Game presentation mounts. */
export const bootstrapGameLanguageFx = Effect.fn("bootstrapGameLanguageFx")(function* () {
	const language = yield* (yield* GameLanguagePreferences).readFx;
	yield* Atom.set(GameLanguageAtom, language);
});
