import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { optimizeItemFn } from "~studio/item-authoring/fn/optimizeItemFn";

/** Build output shares Studio's safe simplifications without rewriting its source definitions. */
export const optimizeGameConfigFn = (config: GameConfigSchema.Type): GameConfigSchema.Type => {
	const entries = Object.entries(config.items).map(
		([uid, item]) =>
			[
				Number(uid),
				optimizeItemFn(item),
			] as const,
	);
	return entries.every(([uid, item]) => item === config.items[uid])
		? config
		: {
				...config,
				items: Object.fromEntries(entries),
			};
};
