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
		"merge-replacement",
		"merge-stack",
		"stack-outcome",
		"merge-target-replacement",
		"merge-target-stack",
		"restore-outcome",
		"remove-outcome",
		"merge-restore",
		"merge-item-outcome",
		"depletion-item-outcome",
		"merge-space",
		"space-outcome",
		"space-reset-outcome",
		"space-reset-target",
		"item-space",
		"playlist-outcome",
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
