import type { GameConfig } from "~/game-config/type/GameConfig";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { readMarkdownResourceFn } from "~/game-config-resource/fn/readMarkdownResourceFn";

/** Static pack presentation held by the entry Scope; no selected-game Runtime or save capability. */
export interface GameEntry {
	readonly config: GameConfig;
	readonly tutorialSeen: boolean;
	/** The pack authored a non-blank introduction letter. */
	readonly hasLetter: boolean;
	readonly resolveResourceFn: (
		reference: readMarkdownResourceFn.Reference,
	) => MediaUrl | undefined;
}
