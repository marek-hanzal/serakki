import { Effect } from "effect";
import { match } from "ts-pattern";

import { resolveActionUnitsInputFx } from "~/production-action/fx/resolveActionUnitsInputFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import { filterInputSlotItemsFn } from "~/production-input/fn/filterInputSlotItemsFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { TypeSchema } from "~/production-input/schema/TypeSchema";

import { resolveInputMaterialRunFx } from "./resolveInputMaterialRunFx";

export namespace resolveInputRunFx {
	export interface Props {
		input: InputSchema.Type;
		inputIndex: NonNegativeIntegerSchema.Type;
		executionUid: IdSchema.Type;
		ownerItemId: IdSchema.Type;
		reservedUnits: ReadonlyMap<IdSchema.Type, number>;
		runtime: RuntimeSchema.Type;
	}
}

/**
 * Resolves and plans one configured input against one explicit runtime snapshot.
 */
export const resolveInputRunFx = Effect.fn("resolveInputRunFx")(function* ({
	input,
	inputIndex,
	executionUid,
	ownerItemId,
	reservedUnits,
	runtime,
}: resolveInputRunFx.Props) {
	return yield* match(input)
		.with(
			{
				type: TypeSchema.enum.Materials,
			},
			(input) => {
				const materialItems = filterInputSlotItemsFn({
					inputIndex,
					items: runtime.items,
					executionUid,
					ownerItemId,
				});
				return resolveInputMaterialRunFx({
					input,
					ownerItemId,
					reservedUnits,
					runtime,
					items: materialItems,
				});
			},
		)
		.with(
			{
				type: TypeSchema.enum.Units,
			},
			(input) => {
				return resolveActionUnitsInputFx({
					input,
					ownerItemId,
					reservedUnits,
					runtime,
				});
			},
		)
		.exhaustive();
});
