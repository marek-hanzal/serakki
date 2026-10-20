import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { readItemLineFn } from "~/production-line/fn/readItemLineFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { assertBoardRuntimeItemFx } from "~/game-runtime/fx/assertBoardRuntimeItemFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
export namespace resolveBoardItemLineFx {
	export interface Result {
		readonly line: LineSchema.Type;
		readonly owner: BoardRuntimeItemSchema.Type;
	}
}

export const resolveBoardItemLineFx = Effect.fnUntraced(function* ({
	item,
	lineUid,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly lineUid: IdSchema.Type;
}) {
	const owner = yield* assertBoardRuntimeItemFx(item);
	const line = readItemLineFn({
		item: owner.item,
		lineUid,
	});
	if (line !== undefined)
		return {
			line,
			owner,
		} satisfies resolveBoardItemLineFx.Result;
	return yield* Effect.fail(
		new LineNotFoundError({
			itemId: owner.id,
			lineUid,
		}),
	);
});
