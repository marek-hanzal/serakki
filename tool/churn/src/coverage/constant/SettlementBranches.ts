/** Counter inheritance and playlist selection have separate state and undo witnesses. */
export const SettlementBranches = {
	transfer: {
		source: "@engine/src/counter-transfer/fn/apply.cpp",
		snapshot: "counter-transfer.cpp",
		branches: {
			different: {
				anchor: "counter.definition_index != effect.counter.index",
			},
		},
	},
	playlist: {
		source: "@engine/src/playlist/fn/select.cpp",
		snapshot: "playlist-select.cpp",
		branches: {
			unchanged: {
				anchor: "session.header.playlist_uid == uid",
			},
		},
	},
} as const;
