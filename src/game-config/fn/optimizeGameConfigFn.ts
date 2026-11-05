import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { optimizeItemFn } from "~/item-authoring/fn/optimizeItemFn";
import { optimizeLineFn } from "~/production-line/fn/optimizeLineFn";
import { optimizeTimerFn } from "~/item-schedule/fn/optimizeTimerFn";

/** Build output shares Studio's safe simplifications without rewriting its source definitions. */
export const optimizeGameConfigFn = (config: GameConfigSchema.Type): GameConfigSchema.Type => {
	const entries = Object.entries(config.items).map(
		([uid, item]) =>
			[
				uid,
				optimizeItemFn(item),
			] as const,
	);
	const spaces = config.spaces.map((space) => {
		const lines = space.lines.map(optimizeLineFn);
		const interval = optimizeTimerFn(space.interval);
		const lifetime = optimizeTimerFn(space.lifetime);
		return interval === space.interval &&
			lifetime === space.lifetime &&
			lines.every((line, index) => line === space.lines[index])
			? space
			: {
					...space,
					lines,
					interval,
					lifetime,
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
