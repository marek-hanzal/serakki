import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Direct target entry; reset intent is consumed before any accepted reset executes. */
export const GameEntrySchema = z
	.object({
		packageId: IdSchema.optional(),
		newGame: z.boolean(),
	})
	.strict();
export type GameEntrySchema = typeof GameEntrySchema;
export namespace GameEntrySchema {
	export type Type = z.infer<GameEntrySchema>;
}
