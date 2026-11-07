import { z } from "zod";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { QuerySchema } from "~/item-query/schema/QuerySchema";
import { TypeSchema } from "./TypeSchema";

/** Every consumer spends a complete disjoint Board cohort in its atomic start/attempt. */
export const MaterialSchema = z
	.strictObject({
		type: TypeSchema.extract([
			"Materials",
		]),
		query: QuerySchema.describe(
			"The Item selector and Board reach used at start. Each identity can pay at most one material input; tools belong in ordinary Conditions.",
		),
		quantity: PositiveIntegerSchema.describe(
			"Exact positive number of matching Board Items consumed by one run. Missing any input prevents the entire start without claiming partial stock.",
		),
	})
	.meta({
		id: "input.MaterialSchema",
		description: "A material Line Input consumed directly from the Board at start.",
	});
export type MaterialSchema = typeof MaterialSchema;
export namespace MaterialSchema {
	export type Type = z.infer<MaterialSchema>;
}
