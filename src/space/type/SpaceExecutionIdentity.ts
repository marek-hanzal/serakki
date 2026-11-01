import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Reset keeps the instance address but retires its previous execution. */
export interface SpaceExecutionIdentity {
	readonly space: IdSchema.Type;
	readonly generation: IdSchema.Type;
}
