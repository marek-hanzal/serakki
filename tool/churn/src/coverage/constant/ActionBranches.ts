/** Tracks the activation and cancellation decisions owned by the native UI commands. */
export const ActionBranches = {
	ui: {
		source: "@engine/src/item-activate/fn/ui.cpp",
		snapshot: "activation-ui.cpp",
		branches: {
			stale: {
				anchor: "items.locations[owner_slot] != item_reference.location",
			},
			open: {
				anchor: "definition.trigger == Trigger::open",
			},
			started: {
				anchor: "if (started)",
				expression: "started",
			},
		},
	},
	tool: {
		source: "@engine/src/item-activate/fn/board.cpp",
		snapshot: "activation-board.cpp",
		branches: {
			manyRecipes: {
				anchor: "definition.recipes.size() != 1",
			},
		},
	},
	cancel: {
		source: "@engine/src/production-control/fn/cancel.cpp",
		snapshot: "production-control-cancel.cpp",
		branches: {
			missing: {
				anchor: "job_slot == slot::kNoSlot",
			},
			disabled: {
				anchor: "!enabled(session, owner_slot, job.recipe_idx, std::optional{job.id}, conditions)",
			},
		},
	},
} as const;
