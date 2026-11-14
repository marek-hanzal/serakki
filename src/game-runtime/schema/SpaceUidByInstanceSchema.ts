import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** An entry establishes initialized existence, even for a room with no Items. */
export const SpaceUidByInstanceSchema = z.record(IdSchema, IdSchema);

export type SpaceUidByInstanceSchema = typeof SpaceUidByInstanceSchema;
export namespace SpaceUidByInstanceSchema {
	export type Type = z.infer<SpaceUidByInstanceSchema>;
}
