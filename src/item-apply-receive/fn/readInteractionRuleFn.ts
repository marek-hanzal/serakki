import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";

/** The first selector match owns one attempt; readiness never participates in selection. */
export const readInteractionRuleFn = ({
	source,
	target,
}: {
	readonly source: ItemSchema.Type;
	readonly target: ItemSchema.Type;
}) => {
	for (const [index, rule] of (source.interactions ?? []).entries())
		if (
			rule.on === "apply" &&
			matchesItemSelectorFn({
				item: target,
				selector: rule.selector,
			})
		)
			return {
				index,
				rule,
			};
	for (const [index, rule] of (target.interactions ?? []).entries())
		if (
			rule.on === "receive" &&
			matchesItemSelectorFn({
				item: source,
				selector: rule.selector,
			})
		)
			return {
				index,
				rule,
			};
	return undefined;
};
