import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import { resolveInputMaterialFn } from "~/production-input/fn/resolveInputMaterialFn";

/** Immediate consumers allocate one disjoint world cohort, without buffers or transport. */
export const resolveQueryMaterialInputsFn = ({
	inputs,
	ownerItemId,
	origin,
	runtime,
}: {
	readonly inputs: readonly InputSchema.Type[];
	readonly ownerItemId: string;
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}): ReadonlyMap<number, InputRun.Resolution> => {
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
		].sort(
			(a, b) =>
				Math.abs(a.location.position.x - origin.position.x) +
					Math.abs(a.location.position.y - origin.position.y) -
					Math.abs(b.location.position.x - origin.position.x) -
					Math.abs(b.location.position.y - origin.position.y) ||
				a.location.position.y - b.location.position.y ||
				a.location.position.x - b.location.position.x ||
				a.id.localeCompare(b.id),
		);
		const selected: string[] = [];
		return [
			{
				input,
				index,
				candidates,
				selected,
			},
		];
	});
	const allocated = new Set<string>();
	const allocateFn = (slot: (typeof slots)[number], limit: number) => {
		for (const candidate of slot.candidates) {
			if (slot.selected.length >= limit) break;
			if (allocated.has(candidate.id)) continue;
			allocated.add(candidate.id);
			slot.selected.push(candidate.id);
		}
	};
	// The same exact selectors/distances as delivery form nested or disjoint sets.
	// Satisfy narrow minima before broad slots and optional range top-ups.
	for (const slot of [
		...slots,
	].sort((a, b) => a.candidates.length - b.candidates.length))
		allocateFn(slot, slot.input.quantity.min);
	for (const slot of slots) allocateFn(slot, slot.input.quantity.max ?? Infinity);
	return new Map(
		slots.map(({ index, input, selected }) => {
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
