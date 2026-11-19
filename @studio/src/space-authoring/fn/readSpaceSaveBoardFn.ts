import type { z } from "zod";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";

/** Masked Items remain draft guides until Save; out-of-bounds placements still require correction. */
export const readSpaceSaveBoardFn = ({
	mask,
	board,
}: Pick<z.infer<typeof SpaceSchema>, "mask" | "board">): z.infer<typeof SpaceSchema>["board"] => {
	const disabled = new Set(mask.map(({ x, y }) => `${x}:${y}`));
	return board.filter(({ x, y }) => !disabled.has(`${x}:${y}`));
};
