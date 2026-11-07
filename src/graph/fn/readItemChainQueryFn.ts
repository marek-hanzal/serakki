import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";

/** Authored-consequence policy for Studio Chain. */
export const readItemChainQueryFn = (
	itemUid: string,
	maxDepth = 5,
	detail: "summary" | "full" = "full",
): GraphQuerySchema.Type => ({
	kind: "traverse",
	from: `item:${itemUid}`,
	direction: "out",
	kinds: [
		"line-item-outcome",
		"interval-item-outcome",
		"interaction-item-outcome",
		"lifetime-item-outcome",
		"reaction-item-outcome",
		"replace-outcome",
		"remove-outcome",
		"counter-outcome",
		"order-outcome",
		"drop-target",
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
	detail,
	limit: 100,
	maxExpansions: 10000,
	timeoutMs: 1000,
});
