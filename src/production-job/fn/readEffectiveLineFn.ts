import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";

export namespace readEffectiveLineFn {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly ownerItem: ItemSchema.Type;
		readonly runtime: Pick<RuntimeSchema.Type, "defaultProductionByOwnerItemId">;
	}

	export type Result = ProductionLineSchema.Type | undefined;
}

/**
 * Resolves one exact owner's runtime override before the immutable authored fallback.
 *
 * A present `null` override deliberately disables the fallback. Invalid persisted
 * line UIDs do not silently fall back; runtime validation owns reporting that stale state.
 */
export const readEffectiveLineFn = ({
	ownerItemId,
	ownerItem,
	runtime,
}: readEffectiveLineFn.Props) => {
	const override = Object.hasOwn(runtime.defaultProductionByOwnerItemId, ownerItemId)
		? runtime.defaultProductionByOwnerItemId[ownerItemId]
		: undefined;
	const productionUid = override === undefined ? ownerItem.production?.defaultLineUid : override;
	if (productionUid === undefined || productionUid === null) return undefined;
	return readProductionLineFn({
		item: ownerItem,
		productionUid,
	});
};
