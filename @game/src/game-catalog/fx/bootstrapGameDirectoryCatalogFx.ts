import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

/** Publishes the renderer process's one authoritative GameDirectory catalog. */
export const bootstrapGameDirectoryCatalogFx = Effect.fn("bootstrapGameDirectoryCatalogFx")(
	function* () {
		const catalog = yield* GameDirectoryCatalog;
		yield* Atom.set(GameDirectoryCatalogOwnerAtom, catalog);
		return catalog;
	},
);
