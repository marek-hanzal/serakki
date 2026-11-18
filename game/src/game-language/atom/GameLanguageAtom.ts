import * as Atom from "effect/reactivity/Atom";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";

/** The one renderer-owned player language; Studio never subscribes to it. */
export const GameLanguageAtom = Atom.make<GameLanguageSchema.Type>("en").pipe(Atom.keepAlive);
