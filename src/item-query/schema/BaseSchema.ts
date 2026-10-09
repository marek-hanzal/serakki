import { z } from "zod";

import { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

/** Item selection shared by spatial queries; the consumer owns candidate eligibility. */
export const BaseSchema = z
	.object({
		/**
		 * Canonical item used to select query candidates.
		 */
		selector: SelectorSchema.describe("The canonical item used to select query candidates."),
	})
	.strict()
	.meta({
		id: "query.BaseSchema",
		description: "The common item selector shared by every runtime item query.",
	});

export type BaseSchema = typeof BaseSchema;

export namespace BaseSchema {
	export type Type = z.infer<BaseSchema>;
}
