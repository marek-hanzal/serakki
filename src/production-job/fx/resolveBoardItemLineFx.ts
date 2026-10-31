import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemLineUseNotFoundError } from "~/item-definition/error/ItemLineUseNotFoundError";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import { assertBoardRuntimeItemFx } from "~/game-runtime/fx/assertBoardRuntimeItemFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
export namespace resolveBoardItemLineFx {
	export interface Result {
		readonly line: Extract<
			ItemLineUse,
			{
				type: "production";
			}
		>;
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
	const line = readItemLineUseFn({
		item: owner.item,
		executionUid,
	});
	if (line?.type === "production")
		return {
			line,
			owner,
		} satisfies resolveBoardItemLineFx.Result;
	return yield* Effect.fail(
		new ItemLineUseNotFoundError({
			itemId: owner.id,
			executionUid,
		}),
	);
});
