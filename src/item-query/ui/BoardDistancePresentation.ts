import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";

export const BoardDistancePresentation = {
	any: {
		description: "Matches every cell in the origin Board, including Self.",
		label: "Any",
	},
	self: {
		description: "Matches the origin cell, including matching material held there.",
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
		description: "Matches every other cell in the origin Board. The origin cell is excluded.",
		label: "Far",
	},
} as const satisfies Record<DistanceSchema.Type, Presentation>;

interface Presentation {
	readonly description: string;
	readonly label: string;
}
