import { match } from "ts-pattern";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";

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
	readonly branch: InteractionParticipant;
}): readonly Item[] => {
	return match({
		on: interaction.on,
		branch,
	})
		.with(
			{
				on: "apply",
				branch: "dragged",
			},
			{
				on: "receive",
				branch: "receiver",
			},
			() => [
				item,
			],
		)
		.otherwise(() =>
			items.filter((item) =>
				matchesItemSelectorFn({
					item,
					selector: interaction.selector,
				}),
			),
		);
};
