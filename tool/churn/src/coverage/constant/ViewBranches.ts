/** Matches native projection decisions to the exact paid, moved and retired subjects in Churn. */
export const ViewBranches = {
	collect: {
		source: "@engine/src/presentation/fn/collect.cpp",
		snapshot: "presentation-collect.cpp",
		branches: {
			watchedJob: {
				anchor: "entry.owner == watched",
			},
		},
	},
	hint: {
		source: "@engine/src/presentation-hint/fn/select.cpp",
		snapshot: "presentation-hint-select.cpp",
		branches: {
			paid: {
				anchor: "!on_board(payload.owner)",
			},
			unseenMaterial: {
				anchor: "!find_actor(previous->actors, payload.source, payload.item_uid)",
			},
		},
	},
	detail: {
		source: "@engine/src/detail-view/fn/write.cpp",
		snapshot: "detail-write.cpp",
		branches: {
			missing: {
				anchor: "if (!view)",
				expression: "!view",
			},
			retiredCounters: {
				anchor: "if (ret->counters)",
				expression: "ret->counters",
			},
		},
	},
	layout: {
		source: "@engine/src/board/fn/layout.cpp",
		snapshot: "board-layout.cpp",
		branches: {
			missing: {
				anchor: "space_slot == kNoSlot",
			},
		},
	},
	inspect: {
		source: "@engine/src/item-state/fn/inspect.cpp",
		snapshot: "item-inspect.cpp",
		branches: {
			missing: {
				anchor: "sel == kNoSlot",
			},
		},
	},
	instances: {
		source: "@engine/src/item-instances/fn/write.cpp",
		snapshot: "item-instances-write.cpp",
		branches: {
			duplicate: {
				anchor: "!seen.insert(id).second",
			},
			missing: {
				anchor: "s == kNoSlot",
			},
			onBoard: {
				anchor: "items.locations[s].space == *filter.space",
			},
		},
	},
} as const;
