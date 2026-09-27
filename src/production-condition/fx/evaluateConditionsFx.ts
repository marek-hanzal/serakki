import { Effect } from "effect";

import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { WhenSchema } from "~/production-condition/schema/WhenSchema";
import { whenFx } from "~/production-condition/fx/whenFx";

/** Ordered conjunction against the caller's pinned snapshot; stop at the first rejection. */
export const evaluateConditionsFx = Effect.fn("evaluateConditionsFx")(function* ({
	origin,
	conditions,
}: {
	readonly origin: BoardLocationSchema.Type;
	readonly conditions: readonly WhenSchema.Type[];
}) {
	for (const when of conditions) {
		if (
			!(yield* whenFx({
				origin,
				when,
			}))
		)
			return false;
	}
	return true;
});
