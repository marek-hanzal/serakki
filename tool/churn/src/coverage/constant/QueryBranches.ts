/** The same query entry point handles both checkpoint validation and live projections. */
export const QueryBranches = {
	source: "@engine/src/session/fn/query.cpp",
	snapshot: "session-query.cpp",
	branches: {
		validate: {
			anchor: "case Operation::checkpoint_validate",
		},
		board: {
			anchor: "if (space_slot != slot::kNoSlot)",
			expression: "space_slot != slot::kNoSlot",
		},
		world: {
			anchor: "focus_kind == 0U",
		},
	},
} as const;
