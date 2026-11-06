import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { matchesItemSelectorFn } from "./matchesItemSelectorFn";

/** Conditions belong to the rule author while Self belongs to the executing participant. */
export const readInteractionSubjectsFn = <Item extends Pick<ItemSchema.Type, "uid" | "groups">>({
	item,
	items,
	interaction,
	branch,
}: {
	readonly item: Item;
	readonly items: readonly Item[];
	readonly interaction: Pick<InteractionSchema.Type, "on" | "selector">;
	readonly branch: InteractionSchema.Participant;
}): readonly Item[] => {
	const ownerBranch = interaction.on === "apply" ? "dragged" : "receiver";
	return branch === ownerBranch
		? [
				item,
			]
		: items.filter((item) =>
				matchesItemSelectorFn({
					item,
					selector: interaction.selector,
				}),
			);
};
