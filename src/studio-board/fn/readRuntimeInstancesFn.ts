import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeInstancesInputSchema } from "~/authoring-mcp/schema/RuntimeInstancesInputSchema";
import type { RuntimeInstancesSchema } from "~/studio-board/schema/RuntimeInstancesSchema";

/** Projects one canonical snapshot, retaining exact Board locations and explicit absent identities. */
export const readRuntimeInstancesFn = (
	runtime: RuntimeSchema.Type,
	filters: RuntimeInstancesInputSchema.Type,
): RuntimeInstancesSchema.Type => {
	const requested = filters.itemIds === undefined ? undefined : new Set(filters.itemIds);
	const definitions = filters.itemUids === undefined ? undefined : new Set(filters.itemUids);
	const present = new Set(runtime.items.map((item) => item.id));
	return {
		instances: runtime.items
			.filter(
				(item) =>
					(requested === undefined || requested.has(item.id)) &&
					(filters.itemUid === undefined || item.item.uid === filters.itemUid) &&
					(definitions === undefined || definitions.has(item.item.uid)) &&
					(filters.space === undefined || item.location.space === filters.space),
			)
			.map((item) => ({
				itemId: item.id,
				revision: item.revision,
				itemUid: item.item.uid,
				title: item.item.title,
				location: item.location,
				schedule: item.schedule ?? null,
			})),
		missingItemIds: [
			...(requested ?? []),
		].filter((id) => !present.has(id)),
	};
};
