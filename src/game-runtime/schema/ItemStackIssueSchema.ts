import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

/** Stack links have one surviving successor, one predecessor per form and bounded depth. */
export const ItemStackIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"ItemStack",
		]),
		itemId: IdSchema,
		ownerItemId: IdSchema.optional(),
		reason: z.enum([
			"owner-missing",
			"multiple-predecessors",
			"depth-exceeded",
		]),
		depth: NonNegativeIntegerSchema.optional(),
		maxDepth: NonNegativeIntegerSchema.optional(),
	})
	.strict()
	.meta({
		id: "ItemStackIssueSchema",
		description: "A missing, shared or excessively deep runtime Item stack link.",
	});

export type ItemStackIssueSchema = typeof ItemStackIssueSchema;

export namespace ItemStackIssueSchema {
	export type Type = z.infer<ItemStackIssueSchema>;
}
