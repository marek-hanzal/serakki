import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** Reads the occupant left by permanent Board retirement. */
export const readItemDetailSuccessorFn = (
	transition: CommittedTransitionSchema.Type,
	removed: RuntimeItemSchema.Type,
): RuntimeIdSchema.Type | undefined =>
	transition.runtime.items.find((item) =>
		isSameGridLocationFn({
			left: item.location,
			right: removed.location,
		}),
	)?.id;
