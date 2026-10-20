import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";

export const ConditionDistancePresentation = {
	...BoardDistancePresentation,
	spaces: {
		description:
			"Matches every live item across all Spaces, including Inventories and held material. Moving or storing an item cannot hide it.",
		label: "Spaces",
	},
} as const satisfies Record<ConditionQuerySchema.Type["distance"], Presentation>;

interface Presentation {
	readonly description: string;
	readonly label: string;
}
