import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { match, P } from "ts-pattern";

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
	const seen = new Set<IdSchema.Type>();
	let current = readItemFn(itemId);
	while (current !== undefined && !seen.has(current.id)) {
		seen.add(current.id);
		const location = current.location;
		const visibility = match(location)
			.with(
				{
					scope: "stack",
				},
				() => false,
			)
			.with(
				{
					scope: P.union("board", "delivery", "terminal"),
				},
				() => true,
			)
			.with(
				{
					scope: "input",
				},
				(location) => {
					current = readItemFn(location.ownerItemId);
					return undefined;
				},
			)
			.with(
				{
					scope: P.union("job", "reserved"),
				},
				(location) => {
					const ownerItemId =
						jobOwnerById === undefined
							? runtime.jobs.find(({ id }) => id === location.jobId)?.ownerItemId
							: jobOwnerById.get(location.jobId);
					current = ownerItemId === undefined ? undefined : readItemFn(ownerItemId);
					return undefined;
				},
			)
			.exhaustive();
		if (visibility !== undefined) return visibility;
	}
	// Visibility never turns missing/cyclic ancestry into a query miss; the physical reader reports it.
	return true;
};
