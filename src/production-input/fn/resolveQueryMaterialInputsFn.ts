import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { matchesQueryLocationFn } from "~/item-query/fn/matchesQueryLocationFn";
import { allocateMaterialSourcesFn } from "~/production-input/fn/allocateMaterialSourcesFn";

/** Plans one snapshot's disjoint material payment without consuming or reserving identities. */
export const resolveQueryMaterialInputsFn = ({
	inputs,
	ownerItemId,
	origin,
	runtime,
}: {
	readonly inputs: readonly InputSchema.Type[];
	readonly ownerItemId?: string;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}): ReadonlyMap<number, InputRun.Resolution> => {
	const materials = inputs.flatMap((input, inputIndex) =>
		input.type === "materials"
			? [
					{
						input,
						inputIndex,
					},
				]
			: [],
	);
	if (materials.length === 0) return new Map();

	const busyOwnerItemIds = new Set(runtime.jobs.map((job) => job.ownerItemId));
	const stock = runtime.items.filter(
		(item) =>
			item.id !== ownerItemId &&
			item.location.space === origin.space &&
			!busyOwnerItemIds.has(item.id),
	);
	const requests = materials.map(({ input, inputIndex }) => ({
		inputIndex,
		quantity: input.quantity,
		itemIds: stock
			.filter(
				(item) =>
					matchesItemSelectorFn({
						item: item.item,
						selector: input.query.selector,
					}) &&
					matchesQueryLocationFn({
						location: item.location,
						origin,
						query: input.query,
					}),
			)
			.sort(
				(a, b) =>
					Math.max(
						Math.abs(a.location.position.x - origin.position.x),
						Math.abs(a.location.position.y - origin.position.y),
					) -
						Math.max(
							Math.abs(b.location.position.x - origin.position.x),
							Math.abs(b.location.position.y - origin.position.y),
						) ||
					a.location.position.y - b.location.position.y ||
					a.location.position.x - b.location.position.x ||
					a.id.localeCompare(b.id),
			)
			.map(({ id }) => id),
	}));
	const allocations = allocateMaterialSourcesFn(requests);
	return new Map(
		materials.map(({ input, inputIndex }) => {
			const selected = allocations.get(inputIndex) ?? [];
			const resolution: InputRun.MaterialResolution = {
				type: "materials",
				required: input.quantity,
				availableQuantity: selected.length,
				missingQuantity: Math.max(0, input.quantity - selected.length),
				ready: selected.length === input.quantity,
			};
			return [
				inputIndex,
				{
					resolution,
					plan: resolution.ready
						? {
								type: "materials",
								item: selected.map((itemId) => ({
									itemId,
								})),
							}
						: undefined,
				},
			];
		}),
	);
};
