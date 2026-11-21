import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";

/** Detaches a canonical value once at admission; all readers share its prepared catalog and Board topology. */
export const prepareGameConfigFn = (config: GameConfigSchema.Type): GameConfig => {
	const { items, spaces, ...fields } = structuredClone(config);
	return {
		...fields,
		spaces: spaces.map((space) => ({
			...space,
			topology: compileSpaceTopologyFn(space),
		})),
		itemById: new Map(
			Object.entries(items).map(
				([key, item]) =>
					[
						Number(key),
						item,
					] as const,
			),
		),
	};
};
