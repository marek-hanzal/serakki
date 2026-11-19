import { z } from "zod";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";

/** One prepared project creation, including the exact resource identities and bodies. */
export const ProjectCreationSchema = z
	.object({
		version: VersionPartsSchema,
		config: GameConfigSchema,
		resources: ResourceSchema.array().readonly(),
	})
	.strict();

export type ProjectCreationSchema = typeof ProjectCreationSchema;

export namespace ProjectCreationSchema {
	export type Type = z.infer<ProjectCreationSchema>;
}
