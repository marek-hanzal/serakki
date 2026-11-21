import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Startup sets the clock, opens one Space and initializes the listed global Spaces. */
export const StartSchema = z
	.object({
		timeOfDayMs: GameTimeSchema,
		currentSpaceUid: IdSchema,
		initialSpaceUids: z
			.array(IdSchema)
			.refine(
				(spaces) => new Set(spaces).size === spaces.length,
				"Each initial Space must occur once.",
			)
			.meta({
				uniqueItems: true,
			}),
	})
	.strict()
	.refine((start) => start.initialSpaceUids.includes(start.currentSpaceUid), {
		message: "The current Space must be explicitly initialized.",
		path: [
			"currentSpaceUid",
		],
	})
	.meta({
		id: "StartSchema",
		description:
			"Initial game time, the home Space shown first and the list of global Spaces to initialize. The board field on each Space definition supplies its starting Items.",
	});
export type StartSchema = typeof StartSchema;
export namespace StartSchema {
	export type Type = z.infer<StartSchema>;
}
