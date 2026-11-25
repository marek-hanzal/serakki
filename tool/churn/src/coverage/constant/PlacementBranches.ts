/** Identifies the native destination selected for a spawn or a relocation of Self. */
export const PlacementBranches = {
	source: "@engine/src/outcome-placement/fn/resolve.cpp",
	snapshot: "outcome-placement-resolve.cpp",
	branches: {
		explicit: {
			anchor: "if (effect.target)",
			expression: "effect.target",
		},
		inventory: {
			anchor: "case DestinationKind::inventory",
		},
		previous: {
			anchor: "case DestinationKind::previous",
		},
	},
} as const;
