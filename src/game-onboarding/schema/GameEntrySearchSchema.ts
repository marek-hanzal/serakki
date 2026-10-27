import { z } from "zod";

/** Desktop welcome and its acquisition action carry the same explicit new/continue intent. */
export const GameEntrySearchSchema = z.object({
	newGame: z.boolean().optional(),
});
export type GameEntrySearchSchema = typeof GameEntrySearchSchema;
export namespace GameEntrySearchSchema {
	export type Type = z.infer<GameEntrySearchSchema>;
}
