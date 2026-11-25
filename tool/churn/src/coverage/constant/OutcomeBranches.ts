/** Native branches that distinguish weighted selection and chance decisions. */
export const OutcomeBranches = {
	source: "@engine/src/outcome-plan/fn/select.cpp",
	snapshot: "outcome-select.cpp",
	branches: {
		precomputed: {
			anchor: "case outcome::Program::Selection::precomputed",
		},
		gated: {
			anchor: "case outcome::Program::Selection::gated",
		},
		unavailable: {
			anchor: "if (!available(choice.available_idx))",
			expression: "!available(choice.available_idx)",
		},
		noEligible: {
			anchor: "if (chosen == nullptr) {\n                return;\n            }",
			expression: "chosen == nullptr",
		},
		oneEligible: {
			anchor: "additional_weight == 0",
		},
		weightBoundary: {
			anchor: "ticket < boundary",
		},
		guaranteed: {
			anchor: "percent == outcome::Roll::kPercentScale",
		},
		nonzero: {
			anchor: "percent != 0 && serakki::random::below",
			expression: "percent != 0",
		},
		chanceTicket: {
			anchor: "serakki::random::below(random, outcome::Roll::kPercentScale) < percent",
		},
	},
} as const;
