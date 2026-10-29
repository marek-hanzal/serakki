import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";

export const BoardDistancePresentation = {
	any: {
		description: "Looks across the whole Board, including the starting cell.",
		label: "Any",
	},
	self: {
		description:
			"Checks the starting cell, including matching materials set aside there for a job.",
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
		description: "Checks all other cells on the same Board, leaving out the starting cell.",
		label: "Far",
	},
} as const satisfies Record<DistanceSchema.Type, Presentation>;

interface Presentation {
	readonly description: string;
	readonly label: string;
}
