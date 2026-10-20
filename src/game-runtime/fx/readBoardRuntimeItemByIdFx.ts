import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { assertBoardRuntimeItemFx } from "~/game-runtime/fx/assertBoardRuntimeItemFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Reads one exact runtime item and asserts that it currently owns a board location. */
export const readBoardRuntimeItemByIdFx = Effect.fn("readBoardRuntimeItemByIdFx")(function* ({
	itemId,
	runtime,
}: {
	readonly itemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItem = yield* readRuntimeItemByIdFx({
		itemId,
		runtime,
	});
	return yield* assertBoardRuntimeItemFx(runtimeItem);
});
