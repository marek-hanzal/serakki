import { z } from "zod";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const InstallationSchema = z
	.object({
		serakki: z.string(),
		config: GameConfigSchema,
		contentHash: z.string().regex(/^[a-f0-9]{64}$/),
		projectRevision: z.number().int().nonnegative(),
		packageId: IdSchema,
		resources: z.array(
			z
				.object({
					uid: IdSchema,
					type: ResourceTypeSchema,
					path: z.string().min(1),
					size: z.number().int().nonnegative(),
					metadata: ResourceMetadataSchema,
				})
				.strict(),
		),
		version: z.string(),
	})
	.strict();

export type InstallationSchema = typeof InstallationSchema;
export namespace InstallationSchema {
	export type Type = z.infer<InstallationSchema>;
}
