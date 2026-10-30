import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { SchemaReferenceProviderSchema } from "./SchemaReferenceProviderSchema";

export const GameSourceProvenanceSchema = z
	.object({
		schema: SchemaReferenceProviderSchema.optional(),
		meta: z.string().min(1).optional(),
		music: z.string().min(1).optional(),
		sfx: z.string().min(1).optional(),
		resources: z.string().min(1).optional(),
		cursors: z.string().min(1).optional(),
		materials: z.string().min(1).optional(),
		atmospheres: z.string().min(1).optional(),
		ruleSets: z.string().min(1).optional(),
		conditions: z.string().min(1).optional(),
		influences: z.string().min(1).optional(),
		spaces: z.string().min(1).optional(),
		translations: z.string().min(1).optional(),
		start: z.string().min(1).optional(),
		items: z.record(IdSchema, z.string().min(1)),
	})
	.strict()
	.meta({
		id: "GameSourceProvenanceSchema",
		description: "The source path that first provided each completed game field and record.",
	});

export type GameSourceProvenanceSchema = typeof GameSourceProvenanceSchema;

export namespace GameSourceProvenanceSchema {
	export type Type = z.infer<GameSourceProvenanceSchema>;
}
