import { type MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { type GameSession } from "~/game-session/type/GameSession";
import { type GameConfig } from "~/game-config/type/GameConfig";
import { type PlayableResource } from "~/playable-game/type/PlayableResource";
/** Package-independent live game consumed by shared gameplay presentation. */
export interface PlayableGame extends GameSession {
	/** Correlates renderer command diagnostics when this session installs them. */
	readonly diagnosticSessionId?: string;
	/** Immutable completed configuration owned by this exact session. */
	readonly config: GameConfig;
	/** Immutable semantic catalog available to presentation runtimes. */
	readonly resources: ReadonlyArray<PlayableResource>;
	/** Resolves one validated session resource to its renderer object URL. */
	readonly getResourceUrlFn: (resourceUid: string) => MediaUrl;
}
