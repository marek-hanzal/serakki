import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Item ancestry loops without reaching a Board, Delivery or Terminal root. */
export const ItemOwnershipCycleIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"ItemOwnershipCycle",
		]),
		itemIds: IdSchema.array()
			.min(1)
			.describe("The exact item identities in ownership order around one cycle."),
	})
	.strict()
	.meta({
		id: "ItemOwnershipCycleIssueSchema",
		description: "A cycle in runtime item ownership.",
	});

export type ItemOwnershipCycleIssueSchema = typeof ItemOwnershipCycleIssueSchema;

export namespace ItemOwnershipCycleIssueSchema {
	export type Type = z.infer<ItemOwnershipCycleIssueSchema>;
}
