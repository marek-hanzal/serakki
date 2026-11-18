import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

/** The displayed owner and recipe; Stop also names the exact active Job. */
export interface ItemLineReference {
	readonly ownerItemId: RuntimeIdSchema.Type;
	readonly productionUid: IdSchema.Type;
	readonly jobId?: RuntimeIdSchema.Type;
}
