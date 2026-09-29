import { Context } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";

/**
 * Provides the loaded canonical game configuration to gameplay effects.
 */
export class GameConfigFx extends Context.Service<GameConfigFx, GameConfig>()("GameConfigFx") {
	//
}
