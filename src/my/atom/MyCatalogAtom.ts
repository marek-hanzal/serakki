import * as Atom from "effect/reactivity/Atom";
import type { MyCatalog } from "../service/MyCatalog";

/** The exact document capability keys both mounted presentation and Checkout-return invalidation. */
export const MyCatalogAtom = Atom.family((catalog: MyCatalog) =>
	Atom.make(catalog.readFx).pipe(Atom.setIdleTTL(0)),
);
