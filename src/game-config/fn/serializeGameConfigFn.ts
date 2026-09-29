import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Publishes a detached canonical DTO; the runtime catalog never crosses JSON or IPC. */
export const serializeGameConfigFn = ({ itemById, ...fields }: GameConfig): GameConfigSchema.Type =>
	structuredClone({
		...fields,
		items: Object.fromEntries(itemById),
	});
