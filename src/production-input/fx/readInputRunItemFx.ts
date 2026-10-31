import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { assertInputRunItemFx } from "~/production-input/fx/assertInputRunItemFx";

export namespace readInputRunItemFx {
	export interface Props {
		ownerItemId: IdSchema.Type;
		executionUid: IdSchema.Type;
		inputIndex: NonNegativeIntegerSchema.Type;
		itemId: IdSchema.Type;
		runtime: RuntimeSchema.Type;
	}
}

/** Reads one exact buffered item allocation from a line-run plan. */
export const readInputRunItemFx = Effect.fn("readInputRunItemFx")(function* ({
	ownerItemId,
	executionUid,
	inputIndex,
	itemId,
	runtime,
}: readInputRunItemFx.Props) {
	const item = yield* readRuntimeItemByIdFx({
		itemId,
		runtime,
	});
	return yield* assertInputRunItemFx({
		ownerItemId,
		executionUid,
		inputIndex,
		item,
	});
});
