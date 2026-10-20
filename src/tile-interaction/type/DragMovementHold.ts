import type { Effect } from "effect";
import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";

export interface DragMovementHold {
	/** Acquisition owns failure reporting once; consumers only observe a usable hold or null. */
	readonly readyFx: Effect.Effect<ItemMovementHold | null>;
	/** Joins pending acquisition before releasing; concurrent cleanup joins one attempt. */
	readonly releaseFx: Effect.Effect<void>;
}
