import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { optimizeItemFn } from "~/item-authoring/fn/optimizeItemFn";
import { optimizeOutcomeTableFn } from "~/outcome/fn/optimizeOutcomeTableFn";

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
		const lines = space.lines.map((line) => {
			if (line.outcome === undefined) return line;
			const outcome = optimizeOutcomeTableFn(line.outcome, space);
			return outcome === line.outcome
				? line
				: {
						...line,
						outcome,
					};
		});
		return lines.every((line, index) => line === space.lines[index])
			? space
			: {
					...space,
					lines,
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
