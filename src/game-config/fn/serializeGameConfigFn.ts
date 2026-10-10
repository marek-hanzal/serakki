import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";

// This transient composition borrows snapshot definitions; only detached DTOs or JSON may escape.
const readCanonicalGameConfigFn = ({ itemById, ...fields }: GameConfig): GameConfigSchema.Type => ({
	...fields,
	items: Object.fromEntries(itemById),
});

/** Publishes a detached canonical DTO; the runtime catalog never crosses JSON or IPC. */
export const serializeGameConfigFn = (config: GameConfig): GameConfigSchema.Type =>
	structuredClone(readCanonicalGameConfigFn(config));

export const encodeGameConfigJsonFn = (config: GameConfig): string =>
	JSON.stringify(readCanonicalGameConfigFn(config));
