import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeInstancesInputSchema } from "~/authoring-mcp/schema/RuntimeInstancesInputSchema";
import type { RuntimeInstancesSchema } from "~/editor-board/schema/RuntimeInstancesSchema";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { readItemTerminalStateFn } from "~/item-terminal/fn/readItemTerminalStateFn";

/** Projects one canonical snapshot, retaining real location scopes and explicit absent identities. */
export const readRuntimeInstancesFn = (
	runtime: RuntimeSchema.Type,
	filters: RuntimeInstancesInputSchema.Type,
): RuntimeInstancesSchema.Type => {
	const requested = filters.itemIds === undefined ? undefined : new Set(filters.itemIds);
	const present = new Set(runtime.items.map((item) => item.id));
	return {
		instances: runtime.items
			.filter(
				(item) =>
					(requested === undefined || requested.has(item.id)) &&
					(filters.itemUid === undefined || item.item.uid === filters.itemUid) &&
					(filters.space === undefined ||
						(item.location.scope === "board" && item.location.space === filters.space)),
			)
			.map((item) => ({
				itemId: item.id,
				itemUid: item.item.uid,
				title: item.item.title,
				location: item.location,
				remainingUnits: readItemRemainingUnitsFn(item) ?? null,
				remainingDurationMs: item.schedule?.remainingDurationMs ?? null,
				termination: readItemTerminalStateFn(item) ?? null,
			})),
		missingItemIds: [
			...(requested ?? []),
		].filter((id) => !present.has(id)),
	};
};
