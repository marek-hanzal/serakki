import { Data } from "effect";

import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";

export class ItemMovementHoldConflictError extends Data.TaggedError(
	"ItemMovementHoldConflictError",
)<ItemMovementHold> {}
