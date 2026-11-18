import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** Masked Items remain draft guides until Save; out-of-bounds placements still require correction. */
export const readSpaceSaveBoardFn = ({
	mask,
	board,
}: Pick<SpaceSchema.Type, "mask" | "board">): SpaceSchema.Type["board"] => {
	const disabled = new Set(mask.map(({ x, y }) => `${x}:${y}`));
	return board.filter(({ x, y }) => !disabled.has(`${x}:${y}`));
};
