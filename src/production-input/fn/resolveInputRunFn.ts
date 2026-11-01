import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { filterInputSlotItemsFn } from "~/production-input/fn/filterInputSlotItemsFn";
import { resolveInputMaterialFn } from "~/production-input/fn/resolveInputMaterialFn";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { InputRun } from "~/production-input/type/InputRun";

export namespace resolveInputRunFn {
	export interface Props {
		readonly input: MaterialSchema.Type;
		readonly inputIndex: NonNegativeIntegerSchema.Type;
		readonly executionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
}

/** Resolves one stored material cohort and prepares its exact allocation without mutation. */
export const resolveInputRunFn = ({
	input,
	inputIndex,
	executionUid,
	ownerItemId,
	runtime,
}: resolveInputRunFn.Props): InputRun.Resolution => {
	const items = filterInputSlotItemsFn({
		inputIndex,
		items: runtime.items,
		executionUid,
		ownerItemId,
	});
	const resolution = resolveInputMaterialFn({
		input,
		storedQuantity: items.length,
	});
	return {
		resolution,
		plan: resolution.ready
			? {
					type: input.type,
					mode: input.mode,
					quantity: resolution.runQuantity,
					item: items.slice(0, resolution.runQuantity).map(({ id }) => ({
						itemId: id,
					})),
				}
			: undefined,
	};
};
