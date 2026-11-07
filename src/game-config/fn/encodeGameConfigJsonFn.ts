import type { GameConfig } from "~/game-config/type/GameConfig";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

/** Hashes and JSON consumers use the same complete field-order policy as published DTOs. */
export const encodeGameConfigJsonFn = (config: GameConfig): string =>
	JSON.stringify(serializeGameConfigFn(config));
