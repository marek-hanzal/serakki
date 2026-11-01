import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { assertInputRunItemFx } from "~/production-input/fx/assertInputRunItemFx";
import { readInputRunItemFx } from "~/production-input/fx/readInputRunItemFx";
import type { InputRun } from "~/production-input/type/InputRun";
import type { ReservedLocationSchema } from "~/item-location/schema/ReservedLocationSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { ReservedRuntimeItemSchema } from "~/game-runtime/schema/ReservedRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

export namespace applyInputMaterialReserveRunPlanFx {
	export interface Props {
		jobId: IdSchema.Type;
		ownerItemId: IdSchema.Type;
		executionUid: IdSchema.Type;
		inputIndex: NonNegativeIntegerSchema.Type;
		plan: InputRun.MaterialPlan;
		runtime: RuntimeSchema.Type;
	}
}

/** Moves one exact reserve allocation from an input buffer into one active job. */
export const applyInputMaterialReserveRunPlanFx = Effect.fn("applyInputMaterialReserveRunPlanFx")(
	function* ({
		jobId,
		ownerItemId,
		executionUid,
		inputIndex,
		plan,
		runtime,
	}: applyInputMaterialReserveRunPlanFx.Props) {
		if (plan.item.length === 0) return runtime;
		const items = [
			...runtime.items,
		];
		const draft = {
			...runtime,
			items,
		} satisfies RuntimeSchema.Type;
		const positionsById = new Map<IdSchema.Type, number[]>(
			plan.item.map(({ itemId }) => [
				itemId,
				[],
			]),
		);
		for (const [index, item] of items.entries()) {
			positionsById.get(item.id)?.push(index);
		}
		for (const allocation of plan.item) {
			const positions = positionsById.get(allocation.itemId) ?? [];
			const firstPosition = positions[0];
			// Read the current first occurrence; a repeated allocation must see its reservation.
			const selected = firstPosition === undefined ? undefined : items[firstPosition];
			const item = yield* selected === undefined
				? readInputRunItemFx({
						ownerItemId,
						executionUid,
						inputIndex,
						itemId: allocation.itemId,
						runtime: draft,
					})
				: assertInputRunItemFx({
						ownerItemId,
						executionUid,
						inputIndex,
						item: selected,
					});
			const location = {
				scope: LocationScopeEnumSchema.enum.Reserved,
				jobId,
				inputIndex,
			} satisfies ReservedLocationSchema.Type;
			const reservedItem = yield* reviseRuntimeItemFx({
				item: {
					...item,
					location,
				} satisfies ReservedRuntimeItemSchema.Type,
			});
			// Match the original all-ID replacement even for a malformed duplicate snapshot.
			for (const position of positions) items[position] = reservedItem;
		}
		return draft;
	},
);
