import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { LineExecutionNotFoundError } from "~/line-execution/error/LineExecutionNotFoundError";
import { readItemLineExecutionFn } from "~/line-execution/fn/readItemLineExecutionFn";
import type { LineExecutionDefinition } from "~/line-execution/type/LineExecutionDefinition";
import { assertBoardRuntimeItemFx } from "~/game-runtime/fx/assertBoardRuntimeItemFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
export namespace resolveBoardItemLineFx {
	export interface Result {
		readonly line: LineExecutionDefinition;
		readonly owner: BoardRuntimeItemSchema.Type;
	}
}

export const resolveBoardItemLineFx = Effect.fnUntraced(function* ({
	item,
	executionUid,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly executionUid: IdSchema.Type;
}) {
	const owner = yield* assertBoardRuntimeItemFx(item);
	const line = readItemLineExecutionFn({
		item: owner.item,
		executionUid,
	});
	if (line !== undefined)
		return {
			line,
			owner,
		} satisfies resolveBoardItemLineFx.Result;
	return yield* Effect.fail(
		new LineExecutionNotFoundError({
			itemId: owner.id,
			executionUid,
		}),
	);
});
