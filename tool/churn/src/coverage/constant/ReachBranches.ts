/** Locations of the five local reaches in the native Board reader. */
export const ReachBranches = {
	source: "@engine/src/population/fn/board.cpp",
	snapshot: "population-board.cpp",
	branches: {
		self: {
			anchor: "reach == Reach::self",
		},
		far: {
			anchor: "reach == Reach::away",
		},
		close: {
			anchor: "(reach == Reach::adjacent)",
		},
		near: {
			anchor: "if (reach == Reach::two) {",
			expression: "reach == Reach::two",
		},
	},
} as const;
