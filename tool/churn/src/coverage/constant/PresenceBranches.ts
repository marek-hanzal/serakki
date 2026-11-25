/** Native branches selecting the Counter bitmask and matching a list entry. */
export const PresenceBranches = {
	source: "@engine/src/counter/fn/has.cpp",
	snapshot: "counter-has.cpp",
	branches: {
		mask: {
			anchor: "counter_index < 64",
		},
		listMatch: {
			anchor: "counter.definition_index == counter_index",
		},
	},
} as const;
