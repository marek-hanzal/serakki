import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { compareItemQueryCandidatesFn } from "~/item-query/fn/compareItemQueryCandidatesFn";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Capture one real Board candidate. Remote selection deliberately has no distance origin. */
export const selectDropTargetFn = ({
	candidates,
	origin,
}: {
	readonly candidates: readonly RuntimeItemSchema.Type[];
	readonly origin?: BoardLocationSchema.Type;
}): ResolvedOutcome.DropTarget | null => {
	const first = candidates
		.filter((item): item is BoardRuntimeItemSchema.Type => item.location.scope === "board")
		.toSorted((left, right) =>
			compareItemQueryCandidatesFn({
				left,
				right,
				origin,
			}),
		)[0];
	return first === undefined
		? null
		: {
				itemId: first.id,
				itemUid: first.item.uid,
				location: first.location,
			};
};
