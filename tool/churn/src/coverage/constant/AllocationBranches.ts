/** Tracks payment, material shortages and attempts to move stock already spent on a Job. */
export const AllocationBranches = {
	match: {
		source: "@engine/src/production-input/fn/match.cpp",
		snapshot: "material-match.cpp",
		branches: {
			heldMaterial: {
				anchor: "if (item_slot == owner_slot || items.holds[item_slot] != 0)",
				expression: "items.holds[item_slot] != 0",
			},
			chainRoot: {
				anchor: "previous == kAbsent",
			},
		},
	},
	failure: {
		source: "@engine/src/production/fn/failure.cpp",
		snapshot: "production-failure.cpp",
		branches: {
			missing: {
				anchor: "case StartBlock::shortage",
			},
		},
	},
	relocate: {
		source: "@engine/src/item-relocate/fn/execute.cpp",
		snapshot: "item-relocate.cpp",
		branches: {
			retired: {
				anchor: "item_slot == kNoSlot",
			},
		},
	},
} as const;
