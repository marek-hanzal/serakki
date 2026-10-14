import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

const sourcePriority = {
	user: 0,
	bundled: 1,
} satisfies Record<GameDirectoryStorage.Candidate["source"], number>;

/** Prefers user packages while preserving discovery order within each source. */
export const compareGameDirectorySourcesFn = (
	left: GameDirectoryStorage.Candidate["source"],
	right: GameDirectoryStorage.Candidate["source"],
) => sourcePriority[left] - sourcePriority[right];
