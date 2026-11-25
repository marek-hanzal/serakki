/** An Interval keeps its credited clock even when applying its Outcome refuses. */
export const IntervalBranches = {
	source: "@engine/src/interval/fn/pulse.hpp",
	snapshot: "interval-pulse.hpp",
	branches: {
		settled: {
			anchor: "serakki::outcome::apply(session, records, plan, random, outcomes, inputs)",
		},
	},
} as const;
