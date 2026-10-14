import * as Atom from "effect/reactivity/Atom";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";

/** React projection of the authoritative catalog SubscriptionRef. */
export const CatalogAtom = Atom.subscriptionRef((get) => {
	const catalog = get(GameDirectoryCatalogOwnerAtom);
	if (catalog === undefined) {
		throw new Error("GameDirectory catalog is not configured.");
	}
	return catalog.state;
}).pipe(Atom.keepAlive);
