import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { optimizeItemFn } from "~/item-authoring/fn/optimizeItemFn";
import { optimizeReactionsFn } from "~/reaction/fn/optimizeReactionsFn";
import { optimizeTimerFn } from "~/item-schedule/fn/optimizeTimerFn";
import { optimizeConditionsFn } from "~/condition/fn/optimizeConditionsFn";
import { readTranslatedLineUidsFn } from "~/pack-translation/fn/readTranslatedLineUidsFn";

/** Build output shares Studio's safe simplifications without rewriting its source definitions. */
export const optimizeGameConfigFn = (config: GameConfigSchema.Type): GameConfigSchema.Type => {
	const translatedLineUids = readTranslatedLineUidsFn(config.translations);
	const entries = Object.entries(config.items).map(
		([uid, item]) =>
			[
				uid,
				optimizeItemFn(item, translatedLineUids),
			] as const,
	);
	const spaces = config.spaces.map((space) => {
		const conditions = optimizeConditionsFn(space.conditions);
		const reactions = optimizeReactionsFn(space.reactions, translatedLineUids);
		const optimizedIntervals = space.interval?.map((timer) =>
			optimizeTimerFn(timer, translatedLineUids),
		);
		const interval = optimizedIntervals?.every(
			(value, index) => value === space.interval?.[index],
		)
			? space.interval
			: optimizedIntervals;
		return conditions === space.conditions &&
			interval === space.interval &&
			reactions === space.reactions
			? space
			: {
					...space,
					conditions,
					reactions,
					interval,
				};
	});
	return entries.every(([uid, item]) => item === config.items[uid]) &&
		spaces.every((space, index) => space === config.spaces[index])
		? config
		: {
				...config,
				items: Object.fromEntries(entries),
				spaces,
			};
};
