import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";

export const ConditionDistancePresentation = {
	...BoardDistancePresentation,
	spaces: {
		description:
			"Checks Items in every Space and Inventory, including materials set aside for a job. Moving or storing an Item does not exclude it.",
		label: "Spaces",
	},
} as const satisfies Record<ConditionQuerySchema.Type["distance"], Presentation>;

interface Presentation {
	readonly description: string;
	readonly label: string;
}
