import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { MyCatalogAtom } from "../atom/MyCatalogAtom";
import type { MyCheckoutSearchSchema } from "../schema/MyCheckoutSearchSchema";
import { MyCatalog } from "../service/MyCatalog";

/** The return marker nudges reconciliation before runtime admission; it grants nothing itself. */
export const reconcileMyCheckoutReturnFx = Effect.fn("reconcileMyCheckoutReturnFx")(function* (
	checkout: MyCheckoutSearchSchema.Type["checkout"],
) {
	if (checkout === undefined) return;
	const catalog = yield* MyCatalog;
	const registry = yield* AtomRegistry.AtomRegistry;
	if (checkout === "complete") yield* catalog.refreshFx;
	else yield* catalog.invalidateFx;
	yield* Effect.sync(() => registry.refresh(MyCatalogAtom(catalog)));
});
