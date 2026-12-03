import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** The starting clock and the shared Space shown first. */
export const StartSchema = z
	.object({
		timeOfDayMs: GameTimeSchema.describe(
			"Time of day a new game starts at; loading a save keeps its saved time.",
		),
		currentSpaceUid: IdSchema,
	})
	.strict()
	.meta({
		id: "StartSchema",
		description: "Initial game time and the home Space shown first.",
	});
export type StartSchema = typeof StartSchema;
export namespace StartSchema {
	export type Type = z.infer<StartSchema>;
}
