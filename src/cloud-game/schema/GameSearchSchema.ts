import { z } from "zod";

/** One-shot request consumed before reset; unowned URL query keys are deliberately stripped. */
export const GameSearchSchema = z.object({
	newGame: z.literal(true).optional().catch(undefined),
});
export type GameSearchSchema = typeof GameSearchSchema;
export namespace GameSearchSchema {
	export type Type = z.infer<GameSearchSchema>;
}
