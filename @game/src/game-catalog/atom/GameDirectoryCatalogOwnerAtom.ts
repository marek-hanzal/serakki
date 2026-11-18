import * as Atom from "effect/reactivity/Atom";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

/** The configured identity of the renderer's one authoritative GameDirectory catalog owner. */
export const GameDirectoryCatalogOwnerAtom = Atom.make<GameDirectoryCatalog | undefined>(
	undefined,
).pipe(Atom.keepAlive);
