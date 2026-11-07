import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { optimizeLineFn } from "~/production-line/fn/optimizeLineFn";
import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";
import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { optimizeReactionsFn } from "~/reaction/fn/optimizeReactionsFn";
import { optimizeTimerFn } from "~/item-schedule/fn/optimizeTimerFn";
import { optimizeConditionsFn } from "~/condition/fn/optimizeConditionsFn";

const optimizeInteractionsFn = (
	interactions: ItemSchema.Type["interactions"],
): ItemSchema.Type["interactions"] => {
	if (interactions === undefined) return undefined;
	const optimizeBranchFn = (branch: DirectOutcomePlanSchema.Type | undefined) => {
		if (branch === undefined) return branch;
		const optimized = optimizeOutcomeTableFn(branch);
		if (optimized === branch) return branch;
		const parsed = DirectOutcomePlanSchema.safeParse({
			...optimized,
			...(branch.available === undefined
				? {}
				: {
						available: branch.available,
					}),
		});
		return parsed.success ? parsed.data : branch;
	};
	const optimizeFn = (interaction: InteractionSchema.Type): InteractionSchema.Type => {
		const dragged = optimizeBranchFn(interaction.dragged);
		const receiver = optimizeBranchFn(interaction.receiver);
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

/** Simplifies authored logic and removes redundant immediate recipe wrappers. */
export const optimizeItemFn = (
	item: ItemSchema.Type,
	translatedLineUids?: ReadonlySet<string>,
): ItemSchema.Type => {
	const conditions = optimizeConditionsFn(item.conditions);
	const reactions = optimizeReactionsFn(item.reactions, translatedLineUids);
	const productions = item.production?.lines.map(optimizeLineFn);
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
	const optimizedIntervals = item.interval?.map((timer) =>
		optimizeTimerFn(timer, translatedLineUids),
	);
	const interval = optimizedIntervals?.every((value, index) => value === item.interval?.[index])
		? item.interval
		: optimizedIntervals;
	return conditions === item.conditions &&
		interval === item.interval &&
		reactions === item.reactions &&
		production === item.production &&
		interactions === item.interactions
		? item
		: {
				...item,
				conditions,
				reactions,
				production,
				interactions,
				interval,
			};
};
