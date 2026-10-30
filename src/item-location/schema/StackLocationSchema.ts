import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { LocationScopeEnumSchema } from "./LocationScopeEnumSchema";

/** The sleeping predecessor belongs to its exact immediate successor, without a grid claim. */
export const StackLocationSchema = z
	.object({
		scope: LocationScopeEnumSchema.extract([
			"Stack",
		]),
		ownerItemId: IdSchema.describe(
			"The exact immediate successor that holds this sleeping form.",
		),
	})
	.strict()
	.meta({
		id: "StackLocationSchema",
		description: "One sleeping form owned by its immediate successor in an Item stack.",
	});

export type StackLocationSchema = typeof StackLocationSchema;

export namespace StackLocationSchema {
	export type Type = z.infer<StackLocationSchema>;
}
