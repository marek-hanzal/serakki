import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Detaches a canonical value once at admission; all readers share its prepared catalog. */
export const prepareGameConfigFn = (config: GameConfigSchema.Type): GameConfig => {
	const { items, ...fields } = structuredClone(config);
	return {
		...fields,
		itemById: new Map(Object.entries(items)),
	};
};
