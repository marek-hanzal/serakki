/** Both the Job and Interval use the ring's overflow path on their due Tick. */
export const DeadlineBranches = {
	source: "@engine/src/timing-wheel/fn/collect.cpp",
	snapshot: "timing-wheel-collect.cpp",
	branches: {
		expansion: {
			anchor: "target_step >= wheel.min_far_step",
		},
		candidate: {
			anchor: "step < target_step + kRingSize",
		},
	},
} as const;
