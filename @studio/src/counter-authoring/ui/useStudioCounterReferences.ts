import { useMemo } from "react";
import type { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";
import { useStudioGraphQuery } from "~studio/graph/ui/useStudioGraphQuery";

/** Reuses the revision-pinned authored graph, including dormant predicates and transfer leaves. */
export const useStudioCounterReferences = (counterUid: number) => {
	const query = useMemo<GraphQuerySchema.Type>(
		() => ({
			kind: "connections",
			from: `counter:${counterUid}`,
			direction: "in",
			maxDepth: 1,
			limit: 1000,
			maxExpansions: 10000,
			timeoutMs: 1000,
			detail: "full",
		}),
		[
			counterUid,
		],
	);
	return useStudioGraphQuery(query);
};
