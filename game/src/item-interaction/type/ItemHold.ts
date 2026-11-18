import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Exact transient ownership of one live identity's action availability. */
export interface ItemHold {
	readonly itemId: IdSchema.Type;
	readonly holdId: IdSchema.Type;
}
