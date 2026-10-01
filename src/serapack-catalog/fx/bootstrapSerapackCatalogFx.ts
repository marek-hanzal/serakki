import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { SerapackCatalogOwnerAtom } from "~/serapack-catalog/atom/SerapackCatalogOwnerAtom";
import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";

/** Publishes the renderer process's one authoritative Serapack catalog. */
export const bootstrapSerapackCatalogFx = Effect.fn("bootstrapSerapackCatalogFx")(function* () {
	const catalog = yield* SerapackCatalog;
	yield* Atom.set(SerapackCatalogOwnerAtom, catalog);
	return catalog;
});
