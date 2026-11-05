import { z } from "zod";
import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { DistanceSchema } from "~/item-location/schema/DistanceSchema";

/** Authored item selection with one explicit spatial reach. */
export const QuerySchema = z
	.strictObject({
		selector: SelectorSchema.describe(
			"One exact Item or one definition-membership group used to select candidates.",
		),
		distance: DistanceSchema,
	})
	.meta({
		id: "QuerySchema",
		description:
			"An item selector and spatial reach within the origin Board. Rule conditions include held items at their physical owner's location; material Autofill selects only Board items. Autofill always excludes its owner.",
	});
export type QuerySchema = typeof QuerySchema;
export namespace QuerySchema {
	export type Type = z.infer<QuerySchema>;
}
