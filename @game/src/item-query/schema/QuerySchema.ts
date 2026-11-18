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
			"An Item selector and spatial reach within the origin Board. Conditions inspect canonical Board occupants. Production material selection excludes its exact owner; consuming another Item aborts its paid work without refund or output.",
	});
export type QuerySchema = typeof QuerySchema;
export namespace QuerySchema {
	export type Type = z.infer<QuerySchema>;
}
