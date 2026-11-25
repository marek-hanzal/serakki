/** LLVM emits the same result switch span for the exact and semantic Drop instantiations. */
export const DropBranches = {
	execute: {
		source: "@engine/src/drop/fn/execute.cpp",
		snapshot: "drop-execute.cpp",
		branches: {
			reject: {
				anchor: "case Kind::reject",
				expectedRegions: 2,
			},
			ignore: {
				anchor: "case Kind::ignored",
				expectedRegions: 2,
			},
			move: {
				anchor: "case Kind::move",
				expectedRegions: 2,
			},
			contact: {
				anchor: "case Kind::interaction",
				expectedRegions: 2,
			},
		},
	},
	classify: {
		source: "@engine/src/drop/fn/classify.cpp",
		snapshot: "drop-classify.cpp",
		branches: {
			exactIgnore: {
				anchor:
					"if (same_location) {\n                    return {Kind::ignored, {}, kNoSlot, kNoSlot, {}};",
				expression: "same_location",
			},
			exactSource: {
				anchor: "items.revisions[source] != command.source.revision",
			},
			exactTarget: {
				anchor: "items.revisions[target] != command.occupant->revision",
			},
		},
	},
	preview: {
		source: "@engine/src/interaction-view/fn/write.cpp",
		snapshot: "interaction-view-write.cpp",
		branches: {
			assistance: {
				anchor: "if (simple_mode)",
				expression: "simple_mode",
			},
		},
	},
} as const;
