import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { LineExecutionDefinition } from "~/line-execution/type/LineExecutionDefinition";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemLineExecutionFn } from "~/line-execution/fn/readItemLineExecutionFn";
import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";

export namespace readEffectiveLineFn {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly ownerItem: ItemSchema.Type;
		readonly runtime: Pick<RuntimeSchema.Type, "defaultProductionByOwnerItemId">;
	}

	export type Result = LineExecutionDefinition | undefined;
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
	const production =
		override === undefined
			? lines.find((line) => line.default)
			: override === null
				? undefined
				: lines.find((line) => line.uid === override);
	if (production === undefined) return undefined;
	const execution = readItemLineExecutionFn({
		item: ownerItem,
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: production.uid,
		}),
	});
	return execution?.type === "production" ? execution : undefined;
};
