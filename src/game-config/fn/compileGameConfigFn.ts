import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";

/** Build and Studio share one pure static preparation; no world observations enter this value. */
export const compileGameConfigFn = (
	config: GameConfigSchema.Type,
): CompiledGameConfigSchema.Type => {
	const source = structuredClone(config);
	return {
		...source,
		spaces: source.spaces.map((space) => ({
			...space,
			topology: compileSpaceTopologyFn(space),
		})),
	};
};
