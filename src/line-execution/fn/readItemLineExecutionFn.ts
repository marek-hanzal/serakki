import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineExecutionsFn } from "~/line-execution/fn/readItemLineExecutionsFn";

export const readItemLineExecutionFn = ({
	item,
	executionUid,
}: {
	readonly item: ItemSchema.Type;
	readonly executionUid: IdSchema.Type;
}) =>
	readItemLineExecutionsFn({
		item,
	}).find((execution) => execution.uid === executionUid);
