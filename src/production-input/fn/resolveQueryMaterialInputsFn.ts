import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import { resolveInputMaterialFn } from "~/production-input/fn/resolveInputMaterialFn";
import { allocateMaterialSourcesFn } from "~/production-input/fn/allocateMaterialSourcesFn";

/** Immediate consumers allocate one disjoint world cohort, without buffers or transport. */
export const resolveQueryMaterialInputsFn = ({
	inputs,
	ownerItemId,
	origin,
	runtime,
	priorInput = [],
}: {
	readonly inputs: readonly InputSchema.Type[];
	readonly ownerItemId?: string;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly priorInput?: readonly InputRun.Plan[];
}): ReadonlyMap<number, InputRun.Resolution> => {
	const claimed = new Set(
		priorInput.flatMap((plan) =>
			plan.type === "materials" ? plan.item.map(({ itemId }) => itemId) : [],
		),
	);
	const slots = inputs.flatMap((input, index) => {
		if (input.type !== "materials") return [];
		const candidates = [
			...readLineInputAutofillSourcesFn({
				owner: {
					id: ownerItemId,
					location: origin,
				},
				runtime,
				query: input.query,
			}),
		]
			.filter(({ id }) => !claimed.has(id))
			.sort(
				(a, b) =>
					Math.abs(a.location.position.x - origin.position.x) +
						Math.abs(a.location.position.y - origin.position.y) -
						Math.abs(b.location.position.x - origin.position.x) -
						Math.abs(b.location.position.y - origin.position.y) ||
					a.location.position.y - b.location.position.y ||
					a.location.position.x - b.location.position.x ||
					a.id.localeCompare(b.id),
			);
		return [
			{
				input,
				index,
				candidates,
			},
		];
	});
	const allocations = allocateMaterialSourcesFn(
		slots.map(({ index, input, candidates }) => ({
			inputIndex: index,
			itemIds: candidates.map(({ id }) => id),
			min: input.quantity.min,
			max: input.quantity.max ?? Infinity,
		})),
	);
	return new Map(
		slots.map(({ index, input }) => {
			const selected = allocations
				.filter(({ inputIndex }) => inputIndex === index)
				.map(({ sourceItemId }) => sourceItemId);
			const resolution = resolveInputMaterialFn({
				input,
				storedQuantity: selected.length,
			});
			return [
				index,
				{
					resolution,
					plan: resolution.ready
						? {
								type: "materials",
								mode: input.mode,
								quantity: resolution.runQuantity,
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
