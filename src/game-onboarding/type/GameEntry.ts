import type { GameConfig } from "~/game-config/type/GameConfig";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** Static pack presentation held by the entry Scope; no selected-game Runtime or save capability. */
export interface GameEntry {
	readonly config: GameConfig;
	readonly tutorialSeen: boolean;
	readonly hero?: MediaUrl;
}
