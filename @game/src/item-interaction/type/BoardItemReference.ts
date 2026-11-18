import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Player intent names one live definition at one exact Board cell, independently of Counter state. */
export interface BoardItemReference {
	readonly itemId: IdSchema.Type;
	readonly itemUid: IdSchema.Type;
	readonly location: BoardLocationSchema.Type;
}
