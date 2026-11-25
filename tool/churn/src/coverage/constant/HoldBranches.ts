/** The Board gesture postpones paid work and expires a pulse before exchanging both Items. */
export const HoldBranches = {
	command: {
		source: "@engine/src/skb3-command/fn/dispatch.cpp",
		snapshot: "ui-dispatch.cpp",
		branches: {
			start: {
				anchor: "case Operation::ui_production_start: {",
				expression: "case Operation::ui_production_start",
			},
			semanticDrop: {
				anchor: "else if (kind == 1U)",
				expression: "kind == 1U",
			},
			exactDrop: {
				anchor: "else if (kind == 2U)",
				expression: "kind == 2U",
			},
		},
	},
	complete: {
		source: "@engine/src/job/fn/complete.hpp",
		snapshot: "job-complete.hpp",
		branches: {
			heldOwner: {
				anchor: "items.holds[owner_slot] != 0",
			},
		},
	},
	cancel: {
		source: "@engine/src/interaction/fn/cancel.cpp",
		snapshot: "interaction-cancel.cpp",
		branches: {
			gesture: {
				anchor: "gesture->id == interaction_id",
			},
		},
	},
	target: {
		source: "@engine/src/interaction/fn/target.cpp",
		snapshot: "interaction-target.cpp",
		branches: {
			stale: {
				anchor: "revision <= active->target_rev",
			},
		},
	},
	swap: {
		source: "@engine/src/item/fn/move.cpp",
		snapshot: "item-move.cpp",
		branches: {
			sameBoard: {
				anchor: "session.items.space_slots[first_slot] != session.items.space_slots[second_slot]",
			},
		},
	},
} as const;
