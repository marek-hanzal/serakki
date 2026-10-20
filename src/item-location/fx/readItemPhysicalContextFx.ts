import { Effect } from "effect";

import { readItemPhysicalAncestryFx } from "~/item-location/fx/readItemPhysicalAncestryFx";

/** Follows semantic ownership until it reaches the grid location that physically contains an item. */
export const readItemPhysicalContextFx = Effect.fn("readItemPhysicalContextFx")(
	(props: readItemPhysicalAncestryFx.Props) => readItemPhysicalAncestryFx(props),
);
