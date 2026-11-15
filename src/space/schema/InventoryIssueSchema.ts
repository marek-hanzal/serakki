import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";

export const InventoryIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"Inventory",
		]),
		itemId: RuntimeIdSchema.optional(),
		space: RuntimeIdSchema.or(z.literal(0)),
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
