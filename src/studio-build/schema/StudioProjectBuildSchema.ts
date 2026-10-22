import { z } from "zod";
import { VersionSchema } from "~/game-version/schema/VersionSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

export const StudioProjectBuildSchema = z
	.object({
		projectId: IdSchema,
		version: VersionSchema,
		revision: z.number().int().nonnegative(),
		contentHash: z
			.string()
			.regex(/^[a-f0-9]{64}$/)
			.optional(),
		size: z.number().int().nonnegative(),
		diagnostics: GameDiagnosticsSchema,
		pack: z.strictObject({
			projectId: GamePackSchema.shape.projectId,
			version: GamePackSchema.shape.version,
			serakki: GamePackSchema.shape.serakki,
			projectRevision: GamePackSchema.shape.projectRevision,
			config: GamePackSchema.shape.config,
		}),
		resources: z.array(
			ProjectResourceSchema.omit({
				pack: true,
			}).extend({
				hash: z
					.string()
					.regex(/^[a-f0-9]{64}$/)
					.optional(),
			}),
		),
	})
	.strict()
	.meta({
		id: "StudioProjectBuildSchema",
		description: "One compiled Studio artifact and its exact selected source-body identities.",
	});

export type StudioProjectBuildSchema = typeof StudioProjectBuildSchema;

export namespace StudioProjectBuildSchema {
	export type Type = z.infer<StudioProjectBuildSchema>;
}
