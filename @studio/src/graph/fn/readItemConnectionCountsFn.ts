import { readItemConnectionQueryFn } from "~studio/graph/fn/readItemConnectionQueryFn";
import { ItemConnectionFilterSchema } from "~studio/graph/schema/ItemConnectionFilterSchema";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";

/** Counts occurrences from an all-directions connection result using the query presets. */
export const readItemConnectionCountsFn = (
	itemUid: number,
	edges: readonly GraphEdge[],
): Readonly<Record<ItemConnectionFilterSchema.Type, number>> => {
	const counts: Record<ItemConnectionFilterSchema.Type, number> = {
		all: 0,
		"applies-to": 0,
		"receives-from": 0,
		"required-by": 0,
		inputs: 0,
		produces: 0,
		"produced-by": 0,
		references: 0,
		"referenced-by": 0,
	};
	for (const filter of ItemConnectionFilterSchema.options) {
		const query = readItemConnectionQueryFn(itemUid, filter);
		counts[filter] = edges.filter(
			(edge) =>
				(query.kinds === undefined || query.kinds.includes(edge.kind)) &&
				((query.direction !== "in" && edge.from === query.from) ||
					(query.direction !== "out" && edge.to === query.from)),
		).length;
	}
	return counts;
};
