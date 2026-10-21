import type { PlayableGame } from "~/playable-game/type/PlayableGame";

/** One revision-pinned, non-persistent gameplay session owned by Studio Board. */
export interface StudioBoardGame extends PlayableGame {
	readonly projectId: string;
	readonly projectRevision: number;
}
