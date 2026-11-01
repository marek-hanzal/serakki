import { match } from "ts-pattern";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Resolves authored cost labels against the exact owner draft, never live Counter state. */
export const readCounterInputPresentationFn = ({
	input,
	ownerItem,
	items,
}: {
	readonly input: CounterInputSchema.Type;
	readonly ownerItem: Pick<ItemSchema.Type, "uid" | "counters">;
	readonly items: GameConfig["itemById"];
}) => {
	const target = match(input.target)
		.with(
			{
				type: "self",
			},
			() => ({
				item: ownerItem,
				payerLabel: "This Item",
				terms: [
					ownerItem.uid,
					"self",
				],
			}),
		)
		.with(
			{
				type: "query",
			},
			({ query }) => {
				const item =
					query.selector.itemUid === ownerItem.uid
						? ownerItem
						: items.get(query.selector.itemUid);
				return {
					item,
					payerLabel: `One matching ${items.get(query.selector.itemUid)?.title || "Item"}`,
					terms: [
						query.selector.itemUid,
						query.distance,
						"query",
					],
				};
			},
		)
		.exhaustive();
	const counter = target.item?.counters?.find(({ uid }) => uid === input.counterUid);
	const counterLabel = counter?.title || counter?.name || "Choose a Counter";
	const costLabel = Number.isFinite(input.cost) ? String(input.cost) : "—";
	return {
		label: `${counterLabel} −${costLabel}`,
		counterLabel,
		payerLabel: target.payerLabel,
		costLabel,
		searchTerms: [
			input.counterUid,
			counter?.name ?? "",
			counter?.title ?? "",
			costLabel,
			target.payerLabel,
			...target.terms,
		],
	};
};
