import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";

/** Ordered authored Rule references for preview and search; no runtime facts are evaluated. */
export const readConditionItemUidsFn = (
	conditionUids: readonly IdSchema.Type[],
	catalog: Pick<ItemSchema.Type, "conditions" | "ruleSets">,
	items: readonly ItemSchema.Type[],
): ReadonlyArray<IdSchema.Type> => {
	const itemUids = new Set<IdSchema.Type>();
	for (const conditionUid of new Set(conditionUids)) {
		const condition = catalog.conditions.find(({ uid }) => uid === conditionUid);
		for (const reference of condition?.ruleSets ?? []) {
			const ruleSet = catalog.ruleSets.find(({ uid }) => uid === reference.ruleSetUid);
			for (const rule of ruleSet?.rules ?? [])
				match(rule)
					.with(
						{
							query: P.select(),
						},
						(query) => {
							for (const item of selectItemsFn({
								items,
								selector: query.selector,
							}))
								itemUids.add(item.uid);
						},
					)
					.with(
						{
							type: "pattern",
						},
						({ cells }) => {
							for (const { expect } of cells)
								match(expect)
									.with("empty", "occupied", () => undefined)
									.otherwise((selector) => {
										for (const item of selectItemsFn({
											items,
											selector,
										}))
											itemUids.add(item.uid);
									});
						},
					)
					.with(
						{
							type: "counter",
							target: {
								type: "query",
							},
						},
						({ target }) => itemUids.add(target.query.selector.itemUid),
					)
					.otherwise(() => undefined);
		}
	}
	return [
		...itemUids,
	];
};
