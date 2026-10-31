import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";

export const readItemLineUseFn = ({
	item,
	executionUid,
}: {
	readonly item: ItemSchema.Type;
	readonly executionUid: IdSchema.Type;
}) =>
	readItemLineUsesFn({
		item,
	}).find((execution) => execution.uid === executionUid);
