import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { optimizeLineFn } from "~/production-line/fn/optimizeLineFn";
import { optimizeWeightedLinesFn } from "~/production-line/fn/optimizeWeightedLinesFn";
import { optimizeReactionsFn } from "~/reaction/fn/optimizeReactionsFn";
import { optimizeTimerFn } from "~/item-schedule/fn/optimizeTimerFn";

const optimizeInteractionsFn = (
	interactions: ItemSchema.Type["interactions"],
): ItemSchema.Type["interactions"] => {
	if (interactions === undefined) return undefined;
	const optimizeFn = (interaction: InteractionSchema.Type): InteractionSchema.Type => {
		const dragged =
			interaction.dragged === undefined
				? undefined
				: optimizeWeightedLinesFn(interaction.dragged);
		const receiver =
			interaction.receiver === undefined
				? undefined
				: optimizeWeightedLinesFn(interaction.receiver);
		return dragged === interaction.dragged && receiver === interaction.receiver
			? interaction
			: {
					...interaction,
					dragged,
					receiver,
				};
	};
	const [first, ...rest] = interactions;
	const head = optimizeFn(first);
	const tail = rest.map(optimizeFn);
	return head === first && tail.every((value, index) => value === rest[index])
		? interactions
		: [
				head,
				...tail,
			];
};

/** Simplifies authored results while preserving every Item/Line identity and unrelated capability. */
export const optimizeItemFn = (item: ItemSchema.Type): ItemSchema.Type => {
	const reactions = optimizeReactionsFn(item.reactions);
	const productions = item.production?.lines.map((production) => {
		const line = optimizeLineFn(production.line);
		return line === production.line
			? production
			: {
					...production,
					line,
				};
	});
	const production =
		item.production === undefined ||
		productions === undefined ||
		productions.every((value, index) => value === item.production?.lines[index])
			? item.production
			: {
					...item.production,
					lines: productions,
				};
	const interactions = optimizeInteractionsFn(item.interactions);
	const interval = optimizeTimerFn(item.interval);
	const lifetime = optimizeTimerFn(item.lifetime);
	return interval === item.interval &&
		lifetime === item.lifetime &&
		reactions === item.reactions &&
		production === item.production &&
		interactions === item.interactions
		? item
		: {
				...item,
				reactions,
				production,
				interactions,
				interval,
				lifetime,
			};
};
