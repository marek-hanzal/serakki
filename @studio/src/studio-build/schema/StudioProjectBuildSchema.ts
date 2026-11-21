import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { VersionSchema } from "~/game-version/schema/VersionSchema";

import { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

export const StudioProjectBuildSchema = z
	.object({
		projectId: OpaqueIdSchema,
		version: VersionSchema,
		revision: z.number().int().nonnegative(),
		contentHash: z.string().regex(/^[a-f0-9]{64}$/),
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
			ResourceProjectionSchema.omit({
				pack: true,
			}).extend({
				hash: z.string().regex(/^[a-f0-9]{64}$/),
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
