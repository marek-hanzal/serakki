const startCandidate = `serakki::production::start(
                    session,
                    records,
                    owner_slot,
                    order.recipe_idx,
                    context,
                    condition_scratch,
                    inputs
                )`;

/** Captures how a queried Order visits candidates and why an attempted start refuses. */
export const OrderBranches = {
	apply: {
		source: "@engine/src/production-order/fn/apply.cpp",
		snapshot: "production-order-apply.cpp",
		branches: {
			self: {
				anchor: "order.is_self",
			},
			accepted: {
				anchor: `if (${startCandidate})`,
				expression: startCandidate,
			},
			candidate: {
				anchor: "index < order.candidate_count",
			},
		},
	},
	start: {
		source: "@engine/src/production/fn/start.cpp",
		snapshot: "production-start.cpp",
		branches: {
			busy: {
				anchor: "blocking_slot != slot::kNoSlot",
			},
			shortage: {
				anchor: "!payment",
			},
		},
	},
} as const;
