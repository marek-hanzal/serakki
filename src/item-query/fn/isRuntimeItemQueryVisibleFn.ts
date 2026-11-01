import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Sleeping production contents are absent; an independent Inventory Board ends this ancestry. */
export const isRuntimeItemQueryVisibleFn = ({
	itemId,
	runtime,
	itemsById,
	jobOwnerById,
}: {
	readonly itemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly itemsById?: ReadonlyMap<IdSchema.Type, RuntimeItemSchema.Type>;
	readonly jobOwnerById?: ReadonlyMap<IdSchema.Type, IdSchema.Type>;
}): boolean => {
	const readItemFn =
		itemsById === undefined
			? (id: IdSchema.Type) => runtime.items.find((item) => item.id === id)
			: (id: IdSchema.Type) => itemsById.get(id);
	let current = readItemFn(itemId);
	// Profiled queries mostly inspect roots or sleeping Stack forms; neither needs cycle tracking.
	const initialScope = current?.location.scope;
	if (initialScope === "stack") return false;
	if (initialScope === "board" || initialScope === "delivery" || initialScope === "terminal")
		return true;
	const seen = new Set<IdSchema.Type>();
	while (current !== undefined && !seen.has(current.id)) {
		seen.add(current.id);
		const location = current.location;
		// biome-ignore lint/plugin/no-switch: Profiled query ancestry hot path: native dispatch avoids repeated ts-pattern matcher allocations.
		switch (location.scope) {
			case "stack":
				return false;
			case "board":
			case "delivery":
			case "terminal":
				return true;
			case "input":
				current = readItemFn(location.ownerItemId);
				break;
			case "job":
			case "reserved": {
				const ownerItemId =
					jobOwnerById === undefined
						? runtime.jobs.find(({ id }) => id === location.jobId)?.ownerItemId
						: jobOwnerById.get(location.jobId);
				current = ownerItemId === undefined ? undefined : readItemFn(ownerItemId);
				break;
			}
			default:
				return location satisfies never;
		}
	}
	// Visibility never turns missing/cyclic ancestry into a query miss; the physical reader reports it.
	return true;
};
