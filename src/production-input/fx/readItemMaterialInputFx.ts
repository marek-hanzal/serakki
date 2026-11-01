import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { InputMaterialNotFoundError } from "~/production-input/error/InputMaterialNotFoundError";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { TypeSchema } from "~/production-input/schema/TypeSchema";

export namespace readItemMaterialInputFx {
	export interface Props {
		inputIndex: NonNegativeIntegerSchema.Type;
		item: ItemSchema.Type;
		executionUid: IdSchema.Type;
		ownerItemId: IdSchema.Type;
	}
}

/**
 * Reads one configured material input from one canonical line-owning item.
 */
export const readItemMaterialInputFx = Effect.fn("readItemMaterialInputFx")(function* ({
	inputIndex,
	item,
	executionUid,
	ownerItemId,
}: readItemMaterialInputFx.Props) {
	const line = readItemLineUseFn({
		item,
		executionUid,
	});
	if (line?.type !== "production") {
		return yield* Effect.fail(
			new ItemLineUseNotFoundError({
				itemId: ownerItemId,
				executionUid,
			}),
		);
	}

	const input = line.input[inputIndex];
	if (input === undefined || input.type !== TypeSchema.enum.Materials) {
		return yield* Effect.fail(
			new InputMaterialNotFoundError({
				ownerItemId,
				executionUid,
				inputIndex,
			}),
		);
	}

	return input satisfies MaterialSchema.Type;
});
