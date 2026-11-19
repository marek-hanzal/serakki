import type { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";

/** Authored-consequence policy for Studio Chain. */
export const readItemChainQueryFn = (itemUid: number, maxDepth: number): GraphQuerySchema.Type => ({
	kind: "traverse",
	from: `item:${itemUid}`,
	direction: "out",
	kinds: [
		"line-item-outcome",
		"interval-item-outcome",
		"interaction-item-outcome",
		"replace-outcome",
		"remove-outcome",
		"counter-outcome",
		"order-outcome",
		"item-space",
		"space-outcome",
		"space-reset-outcome",
		"space-reset-target",
		"playlist-outcome",
		"atmosphere-outcome",
		"start-space",
		"inventory-space",
		"space-item",
	],
	maxDepth,
	detail: "full",
	limit: 100,
	maxExpansions: 10000,
	timeoutMs: 1000,
});
