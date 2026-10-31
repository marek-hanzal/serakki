import { Effect, Option } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import { narrowInputRuntimeItemFn } from "~/production-input/fn/narrowInputRuntimeItemFn";
import type { InputRuntimeItemSchema } from "~/game-runtime/schema/InputRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

export namespace assertInputRunItemFx {
	export interface Props {
		ownerItemId: IdSchema.Type;
		executionUid: IdSchema.Type;
		inputIndex: NonNegativeIntegerSchema.Type;
		item: RuntimeItemSchema.Type;
	}
}

/** Validates the current selected identity against one exact line-input slot. */
export const assertInputRunItemFx = ({
	ownerItemId,
	executionUid,
	inputIndex,
	item: runtimeItem,
}: assertInputRunItemFx.Props): Effect.Effect<
	InputRuntimeItemSchema.Type,
	InputRunPlanInvalidError
> => {
	const item = Option.getOrUndefined(narrowInputRuntimeItemFn(runtimeItem));
	const validLocation =
		item !== undefined &&
		item.location.ownerItemId === ownerItemId &&
		item.location.executionUid === executionUid &&
		item.location.inputIndex === inputIndex;
	if (!validLocation || item === undefined) {
		return Effect.fail(
			new InputRunPlanInvalidError({
				ownerItemId,
				executionUid,
				inputIndex,
				itemId: runtimeItem.id,
			}),
		);
	}

	return Effect.succeed(item);
};
