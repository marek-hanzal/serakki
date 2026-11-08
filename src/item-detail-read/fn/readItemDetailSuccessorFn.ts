import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";

/** Reads the occupant left by permanent Board retirement. */
export const readItemDetailSuccessorFn = (
	transition: CommittedTransitionSchema.Type,
	removed: RuntimeItemSchema.Type,
): string | undefined =>
	transition.runtime.items.find((item) =>
		isSameGridLocationFn({
			left: item.location,
			right: removed.location,
		}),
	)?.id;
