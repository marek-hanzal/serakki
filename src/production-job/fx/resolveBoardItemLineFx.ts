import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ProductionLineNotFoundError } from "~/production/error/ProductionLineNotFoundError";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
export namespace resolveBoardItemLineFx {
	export interface Result {
		readonly line: ProductionLineSchema.Type;
		readonly owner: RuntimeItemSchema.Type;
	}
}

export const resolveBoardItemLineFx = Effect.fnUntraced(function* ({
	item,
	productionUid,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly productionUid: IdSchema.Type;
}) {
	const owner = item;
	const line = readProductionLineFn({
		item: owner.item,
		productionUid,
	});
	if (line !== undefined)
		return {
			line,
			owner,
		} satisfies resolveBoardItemLineFx.Result;
	return yield* Effect.fail(
		new ProductionLineNotFoundError({
			itemId: owner.id,
			productionUid,
		}),
	);
});
