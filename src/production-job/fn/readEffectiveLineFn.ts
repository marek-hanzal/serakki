import { match, P } from "ts-pattern";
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
	const lines = ownerItem.production?.lines ?? [];
	const override = Object.hasOwn(runtime.defaultProductionByOwnerItemId, ownerItemId)
		? runtime.defaultProductionByOwnerItemId[ownerItemId]
		: undefined;
	const production = match(override)
		.with(undefined, () => lines.find((line) => line.default))
		.with(null, () => undefined)
		.with(P.string, (uid) => lines.find((line) => line.uid === uid))
		.exhaustive();
	if (production === undefined) return undefined;
	const execution = readItemLineUseFn({
		item: ownerItem,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: production.uid,
		}),
	});
	return execution?.type === "production" ? execution : undefined;
};
