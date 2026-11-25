/** LLVM decision spans in the native Pattern evaluator. */
export const PatternBranches = {
	source: "@engine/src/condition/fn/pattern.cpp",
	snapshot: "condition-pattern.cpp",
	branches: {
		occupancy: {
			anchor: "pattern.occupancy_only",
		},
		required: {
			anchor: "(window & pattern.required_mask) == pattern.required_mask",
		},
		empty: {
			anchor: "(window & pattern.empty_mask) == 0",
		},
		rejected: {
			anchor: "cell.expect_empty ? hit : !hit",
		},
	},
} as const;
