import type { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";

/** Transport prepared static data to an engine without repeating authored compilation. */
export const serializeCompiledGameConfigFn = ({
	itemById,
	...fields
}: GameConfig): CompiledGameConfigSchema.Type =>
	normalizeGameConfigFn({
		...fields,
		items: Object.fromEntries(itemById),
	});
