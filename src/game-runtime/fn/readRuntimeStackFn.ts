import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Reads this exact form followed by its predecessors; canonical validation owns malformed links. */
export const readRuntimeStackFn = ({
	itemId,
	runtime,
}: {
	readonly itemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}): readonly RuntimeItemSchema.Type[] => {
	const predecessors = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	for (const item of runtime.items) {
		if (item.location.scope === "stack" && !predecessors.has(item.location.ownerItemId))
			predecessors.set(item.location.ownerItemId, item);
	}
	const forms: RuntimeItemSchema.Type[] = [];
	const seen = new Set<IdSchema.Type>();
	let current = runtime.items.find(({ id }) => id === itemId);
	while (current !== undefined && !seen.has(current.id)) {
		forms.push(current);
		seen.add(current.id);
		current = predecessors.get(current.id);
	}
	return forms;
};
