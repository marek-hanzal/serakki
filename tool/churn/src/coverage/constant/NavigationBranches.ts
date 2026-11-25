/** The startup fixture reaches a runtime boundary, a live artwork variant and global navigation. */
export const NavigationBranches = {
	start: {
		source: "@engine/src/start/fn/execute.cpp",
		snapshot: "game-start.cpp",
		branches: {
			alreadyStarted: {
				anchor: "session.header.current_space != 0",
			},
		},
	},
	artwork: {
		source: "@engine/src/artwork/fn/material.cpp",
		snapshot: "artwork-material.cpp",
		branches: {
			selected: {
				anchor:
					"serakki::condition::evaluate(\n                    alternative.condition_index,\n                    serakki::condition::live(session, item_slot),\n                    scratch\n                )\n                    .active",
			},
		},
	},
	navigation: {
		source: "@engine/src/space-navigation/fn/apply.cpp",
		snapshot: "space-navigation-apply.cpp",
		branches: {
			global: {
				anchor: "case serakki::space::destination::Kind::global",
			},
			noPrevious: {
				anchor: "destination.captured_space == 0",
			},
		},
	},
} as const;
