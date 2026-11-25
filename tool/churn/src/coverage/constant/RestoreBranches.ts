/** The retry resumes a validated checkpoint with an Atmosphere transition already in flight. */
export const RestoreBranches = {
	restore: {
		source: "@engine/src/session/fn/restore.cpp",
		snapshot: "session-restore.cpp",
		branches: {
			atmospheres: {
				anchor: "if (state.atmospheres)",
				expression: "state.atmospheres",
			},
		},
	},
} as const;
