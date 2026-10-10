import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { UnitSourceSchema } from "~/production-input/schema/UnitSourceSchema";
import type { UnitCostSchema } from "~/production-input/schema/UnitCostSchema";
import { resolveActionUnitFn } from "~/production-action/fn/resolveActionUnitFn";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace resolveActionUnitFx {
	export interface Props {
		readonly units: UnitCostSchema.Type | undefined;
		readonly ownerItemId: IdSchema.Type;
		readonly reservedUnits: ReadonlyMap<IdSchema.Type, number>;
		readonly targetItemId?: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Reserves one optional action cost against the same immutable runtime snapshot. */
export const resolveActionUnitFx = Effect.fn("resolveActionUnitFx")(function* ({
	units,
	ownerItemId,
	reservedUnits,
	targetItemId,
	runtime,
}: resolveActionUnitFx.Props): Effect.fn.Return<resolveActionUnitFn.Result, ItemNotFoundError> {
	if (units === undefined) {
		return {
			ready: true,
		} satisfies resolveActionUnitFn.Result;
	}

	const itemId = units.from === UnitSourceSchema.enum.Self ? ownerItemId : targetItemId;
	if (itemId === undefined) {
		return {
			ready: false,
		} satisfies resolveActionUnitFn.Result;
	}

	const item = yield* readRuntimeItemByIdFx({
		itemId,
		runtime,
	});
	return resolveActionUnitFn({
		cost: units.cost,
		payer: item,
		ownerItemId,
		reservedUnits,
		runtime,
	});
});
