import { z } from "zod";
import { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import { BaseSchema } from "./BaseSchema";

/** Authored item selection with one explicit spatial reach. */
export const QuerySchema = z
	.object({
		...BaseSchema.shape,
		distance: DistanceSchema,
	})
	.strict()
	.meta({
		id: "QuerySchema",
		description:
			"An item selector and spatial reach within the origin Board. Rule conditions include held items at their physical owner's location; material Autofill and unit payers select only Board items. Autofill always excludes its owner.",
	});
export type QuerySchema = typeof QuerySchema;
export namespace QuerySchema {
	export type Type = z.infer<QuerySchema>;
}
