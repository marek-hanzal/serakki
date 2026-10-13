import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";

export const BoardDistancePresentation = {
	any: {
		description: "Matches every cell in the origin Board, including Self.",
		label: "Any",
	},
	self: {
		description: "Matches the origin cell at board distance 0.",
		label: "Self",
	},
	close: {
		description: "Matches items exactly 1 cell away, including diagonals.",
		label: "Close",
	},
	"near-close": {
		description: "Matches items 1 or 2 cells away, including diagonals, but excludes Self.",
		label: "Near-Close",
	},
	near: {
		description: "Matches items exactly 2 cells away, including diagonals.",
		label: "Near",
	},
	far: {
		description: "Matches any positive board distance and excludes only Self.",
		label: "Far",
	},
} as const satisfies Record<DistanceSchema.Type, Presentation>;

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
