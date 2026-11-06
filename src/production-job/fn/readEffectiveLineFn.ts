import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

export namespace readEffectiveLineFn {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly ownerItem: ItemSchema.Type;
		readonly runtime: Pick<RuntimeSchema.Type, "defaultProductionByOwnerItemId">;
	}

	export type Result = ItemLineUse | undefined;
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
	const execution = readItemLineUseFn({
		item: ownerItem,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: productionUid,
		}),
	});
	return execution?.type === "production" ? execution : undefined;
};
