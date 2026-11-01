import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

export const InventoryIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"Inventory",
		]),
		itemId: IdSchema.optional(),
		space: IdSchema,
		path: z.array(
			z.union([
				z.string(),
				NonNegativeIntegerSchema,
			]),
		),
		reason: z.enum([
			"duplicate-owner",
			"invalid-instance",
			"missing-space",
			"missing-owner",
			"uninitialized-instance",
			"self-contained",
		]),
	})
	.strict()
	.meta({
		id: "InventoryIssueSchema",
	});
export type InventoryIssueSchema = typeof InventoryIssueSchema;
export namespace InventoryIssueSchema {
	export type Type = z.infer<InventoryIssueSchema>;
}
