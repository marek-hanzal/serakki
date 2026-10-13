import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Exact transient ownership of one live identity's autonomous movement. */
export interface ItemMovementHold {
	readonly itemId: IdSchema.Type;
	readonly holdId: IdSchema.Type;
}
