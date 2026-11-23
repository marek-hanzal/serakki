import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { optimizeItemFn } from "~studio/game-config/fn/optimizeItemFn";

/** Build output applies safe Item simplifications without rewriting the source definitions. */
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
