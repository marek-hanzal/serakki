/** Traces Move and Recipe visibility within the routing Tick. */
export const RoutingBranches = {
	search: {
		source: "@engine/src/routing/fn/next.cpp",
		snapshot: "routing-next.cpp",
		branches: {
			groupTargets: {
				anchor: "if (selector.kind == serakki::selector::Kind::item)",
				expression: "selector.kind == serakki::selector::Kind::item",
			},
			earlierTarget: {
				anchor: "cell < best_target",
			},
			noChoice: {
				anchor: "if (count == 0)",
				expression: "count == 0",
			},
			masked: {
				anchor: "if ((definition.enabled_rows[y] & bit) == 0) {\n                    return;\n",
				expression: "(definition.enabled_rows[y] & bit) == 0",
			},
		},
	},
	admission: {
		source: "@engine/src/production-control/fn/enabled.cpp",
		snapshot: "production-control-enabled.cpp",
		branches: {
			hidden: {
				anchor: "!gate(session, owner_slot, recipe.visible_idx, scratch).active",
			},
		},
	},
	status: {
		source: "@engine/src/production/fn/status.cpp",
		snapshot: "production-status.cpp",
		branches: {
			shown: {
				anchor: "(shown.active ? 1U : 0U)",
				expression: "shown.active",
			},
		},
	},
} as const;
