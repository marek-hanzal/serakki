import { Effect, Option } from "effect";
import { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";
import { readPhysicalRootOriginFn } from "~/item-location/fn/readPhysicalRootOriginFn";

import { readItemPhysicalAncestryFx } from "~/item-location/fx/readItemPhysicalAncestryFx";

/** Follows semantic ownership until it reaches the grid location that physically contains an item. */
export const readItemPhysicalContextFx = Effect.fn("readItemPhysicalContextFx")(function* (
	props: readItemPhysicalAncestryFx.Props,
) {
	const origin = readPhysicalRootOriginFn(props.item.location);
	if (origin !== undefined)
		return {
			origin,
		};
	const shared = Option.getOrUndefined(yield* Effect.serviceOption(ItemPhysicalContextFx));
	return yield* shared?.runtime === props.runtime
		? shared.readFx(props.item)
		: readItemPhysicalAncestryFx(props);
});
