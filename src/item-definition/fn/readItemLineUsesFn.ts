import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

type OwnedLine<Entry, Outcome> = Omit<Entry, "outcome"> & {
	readonly outcome?: Outcome;
};

export namespace readItemLineUsesFn {
	export interface Definition<Outcome> {
		readonly production?: {
			readonly defaultLineUid?: ProductionLineSchema.Type["uid"];
			readonly lines: readonly OwnedLine<ProductionLineSchema.Type, Outcome>[];
		};
	}
}

/** Projects each consumer's owned recipe without sharing its runtime bucket. */
export const readItemLineUsesFn = <Outcome = LineSchema.Type["outcome"]>({
	item,
}: {
	readonly item: readItemLineUsesFn.Definition<Outcome>;
}) => {
	const executions: ItemLineUse<Outcome>[] = [];
	const production = item.production;
	for (const line of production?.lines ?? []) {
		executions.push({
			...line,
			default: line.uid === production?.defaultLineUid,
			uid: readItemLineUseUidFn({
				type: "production",
				uid: line.uid,
			}),
			lineUid: line.uid,
			type: "production",
			sourceUid: line.uid,
			trigger: "manual",
		});
	}

	return executions;
};
