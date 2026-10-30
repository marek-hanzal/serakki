import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** The explicit initial list preserves when global gameplay starts, independently of visibility. */
export const StartSchema = z
	.object({
		time: GameTimeSchema,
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
	.meta({
		id: "StartSchema",
		description: "Initial game time, global Space instances and current Space.",
	});
export type StartSchema = typeof StartSchema;
export namespace StartSchema {
	export type Type = z.infer<StartSchema>;
}
