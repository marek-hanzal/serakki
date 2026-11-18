import { z } from "zod";

import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

export const GameSourceProvenanceSchema = z
	.object({
		schema: z
			.object({
				path: z.string().min(1),
			})
			.strict()
			.optional(),
		meta: z.string().min(1).optional(),
		music: z.string().min(1).optional(),
		sfx: z.string().min(1).optional(),
		resources: z.string().min(1).optional(),
		cursors: z.string().min(1).optional(),
		materials: z.string().min(1).optional(),
		atmospheres: z.string().min(1).optional(),
		spaces: z.string().min(1).optional(),
		translations: z.string().min(1).optional(),
		start: z.string().min(1).optional(),
		items: z.record(IdKeySchema, z.string().min(1)),
	})
	.strict()
	.meta({
		id: "GameSourceProvenanceSchema",
		description: "The project snapshot source path for each completed game field and Item.",
	});

export type GameSourceProvenanceSchema = typeof GameSourceProvenanceSchema;

export namespace GameSourceProvenanceSchema {
	export type Type = z.infer<GameSourceProvenanceSchema>;
}
