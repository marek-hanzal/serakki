import { z } from "zod";
import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Authored new-world time and template assignments without duplicated layout. */
export const StartSchema = z
	.object({
		time: GameTimeSchema.describe(
			"Initial world time in game minutes; 720 is 12:00. Applied only to a new game.",
		),
		currentSpace: AuthoredSpaceSchema.describe(
			"The board space presented when a new game starts.",
		),
		spaces: z
			.array(
				z
					.object({
						space: AuthoredSpaceSchema,
						templateUid: IdSchema,
					})
					.strict(),
			)
			.refine(
				(spaces) => new Set(spaces.map((entry) => entry.space)).size === spaces.length,
				"Each initial space must have only one template.",
			)
			.describe(
				"Initial template assignments; canonical validation requires unique space values.",
			)
			.meta({
				"x-serakki-canonical-validation": [
					"unique-initial-spaces",
				],
			}),
	})
	.strict()
	.meta({
		id: "StartSchema",
		description: "Initial world time and template assignments for its spaces.",
	});
export type StartSchema = typeof StartSchema;
export namespace StartSchema {
	export type Type = z.infer<StartSchema>;
}
