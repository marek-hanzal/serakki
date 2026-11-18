import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";

const sourcePriority = {
	user: 0,
	bundled: 1,
} satisfies Record<GameDirectoryFileSchema.Type["source"], number>;

/** Prefers user packages while preserving discovery order within each source. */
export const compareGameDirectorySourcesFn = (
	left: GameDirectoryFileSchema.Type["source"],
	right: GameDirectoryFileSchema.Type["source"],
) => sourcePriority[left] - sourcePriority[right];
