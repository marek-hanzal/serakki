import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";

/** Settings serializes language commands; accepted writes publish before their view can retire. */
export const setGameLanguageAtom = RendererCommandRuntime.fn((language: GameLanguageSchema.Type) =>
	Effect.gen(function* () {
		const selected = GameLanguageSchema.parse(language);
		yield* (yield* PlayerPreferences).updateFx({
			language: selected,
		});
		yield* Atom.set(GameLanguageAtom, selected);
	}).pipe(Effect.uninterruptible),
).pipe(Atom.setIdleTTL(0));
